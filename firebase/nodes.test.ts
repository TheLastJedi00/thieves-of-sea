import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { chestSpot, CLAIM_TIME, findId, keyOf, LIMITS, LEASE_TIME, mapNodes, ROOT, SCHEMA_VERSION, seaTime, serverMs, type NodeRef } from '../src/net/schema';
import type { ShipSlot } from '../src/net/position';
import type { Json } from '../src/net/codec';
import { startVoyage } from '../src/controls/voyage';
import { IDLE_CANNON } from '../src/combat/cannon';
import { nextDawn } from '../src/atmosphere/day';
import { SHIPS } from '../src/ships';
import { pileOf } from '../src/items/inventory';
import { fullStock } from '../src/items/items';
import { intact, type ShipDamage } from '../src/damage/damage';
import { atRest } from '../src/controls/work';
import { HARBORS } from '../src/world/harbors';
import type { Cargo } from '../src/cargo/cargo';
import { LOOT_CYCLE } from '../src/economy/loot';
import { SERVER_TIME, type Changes } from '../src/net/transport';
import { RulesBench } from './bench';

/**
 * Cada nó, com o que as regras deixam e o que recusam. No mapa há uma chalupa (vaga 0) com `ana` e `bia`, e um
 * bergantim (vaga 1) com `caio`. `ana` é a responsável pela chalupa. `eva` não é de lugar nenhum.
 */
const MAP = 'aB3dE9';
const [CREW, FOES] = ['crew00000000', 'crew00000001'];
const m = mapNodes(MAP);
const [OWN, FOE]: ShipSlot[] = [0, 1];
const PLACE = { x: 100, z: -200, heading: 1 };

let bench: RulesBench;
beforeAll(async () => {
  bench = await RulesBench.open('nos');
});
afterAll(() => bench.clear());

const now = (): number => seaTime(Date.now());
const set = <T>(node: NodeRef<T>, value: T): Changes => ({ [node.path]: node.write(value) });
const voyageAt = (place: Partial<typeof PLACE>, t: number, course: object = {}): Json => {
  const { course: base, ...rest } = startVoyage({ ...PLACE, ...place }, t);
  return m.voyage(OWN).write({ ...rest, course: { ...base, ...course } });
};
const put = (...changes: Changes[]): Promise<void> => bench.put(Object.assign({}, ...changes));
const allowed = async (uid: string | null, changes: Changes, why = Object.keys(changes).join()): Promise<void> => expect(await bench.writes(uid, changes), `${uid} deveria gravar ${why}: ${JSON.stringify(changes)}`).toBe(true);
const denied = async (uid: string | null, changes: Changes, why = Object.keys(changes).join()): Promise<void> => expect(await bench.writes(uid, changes), `${uid} não deveria gravar ${why}: ${JSON.stringify(changes)}`).toBe(false);
/** Recusa cada valor bruto de um nó. */
const rejects = async (uid: string, path: string, values: readonly Json[]): Promise<void> => {
  for (const value of values) await denied(uid, { [path]: value });
};

beforeEach(async () => {
  await bench.clear();
  const at = Date.now();
  const player = (ship: ShipSlot, seat: number) => ({ ship, seat, nickname: `Marujo ${seat}`, joinedAt: at });
  const member = (place: number) => ({ nickname: `Marujo ${place}`, place, joinedAt: at });
  await put(
    set(m.info, { version: SCHEMA_VERSION, seed: 7, createdAt: at }),
    set(m.player('ana'), player(OWN, 0)), set(m.player('bia'), player(OWN, 1)), set(m.player('caio'), player(FOE, 2)),
    set(m.ship(OWN), { ship: 'sloop', crew: CREW, harbor: 'porto-do-meio' }), set(m.ship(FOE), { ship: 'brigantine', crew: FOES, harbor: 'porto-do-meio' }),
    set(ROOT.crew(CREW), { code: 'ABCDEF', ship: 'sloop', captain: 'ana', createdAt: at, members: { ana: member(0), bia: member(1) }, sailing: { map: MAP, slot: OWN } }),
    set(ROOT.crew(FOES), { code: 'GHJKLM', ship: 'brigantine', captain: 'caio', createdAt: at, members: { caio: member(0) }, sailing: { map: MAP, slot: FOE } }),
    set(ROOT.code('ABCDEF'), CREW),
    { [m.voyage(OWN).path]: voyageAt({}, now() - 10) },
    set(m.lease(OWN), { seat: 0, at }), set(m.lease(FOE), { seat: 2, at }),
  );
});

describe('leitura', () => {
  it('o mapa, a tripulação e a presença são só de quem é de lá', async () => {
    const ways: [string, string[]][] = [[`m/${MAP}`, ['ana', 'bia', 'caio']], [`on/${MAP}`, ['ana', 'bia', 'caio']], [`t/${CREW}`, ['ana', 'bia']], [`on/${CREW}`, ['ana', 'bia']], [`off/${CREW}`, ['ana', 'bia']]];
    for (const [path, readers] of ways) {
      for (const uid of ['ana', 'bia', 'caio', 'eva', null]) expect(await bench.reads(uid, path), `${uid} lê ${path}`).toBe(uid !== null && readers.includes(uid));
    }
  });

  it('ninguém lista mapas, tripulações ou códigos, nem lê o que é da API', async () => {
    for (const path of ['', 'm', 't', 'on', 'off', 'codes', 'codes/ABCDEF', 'slots', `slots/${MAP}`, 'limits', 'limits/ana']) expect(await bench.reads('ana', path), path).toBe(false);
  });
});

describe('só a API escreve', () => {
  it('vagas, códigos, contagens, tripulação, mapa, jogadores e navios', async () => {
    const at = Date.now();
    const changes: Changes[] = [
      set(ROOT.slots, {}), { slots: { x: 1 } }, set(ROOT.code('NPQRST'), CREW), set(ROOT.quota('ana'), { since: at, requests: 0, wrongCodes: 0 }),
      { [`t/${CREW}/k`]: 'bia' }, { [`t/${CREW}/u/eva`]: { k: 'Eva', j: 1, at } }, { [`t/${CREW}`]: null }, { 't/crew00000009': { c: 'NPQRST' } },
      set(m.info, { version: SCHEMA_VERSION, seed: 8, createdAt: at }), { [`m/${MAP}/a/seed`]: 1 },
      set(m.player('ana'), { ship: FOE, seat: 3, nickname: 'Ana', joinedAt: at }), { [`m/${MAP}/u/ana/k`]: 'Outro' }, { [`m/${MAP}/u/ana`]: null }, { [`m/${MAP}/z`]: 0 },
      { [`m/${MAP}/b/0/k`]: 'galleon' }, { [`m/${MAP}`]: null }, { [`m/${MAP}/z`]: 1 },
    ];
    for (const it of changes) await denied('ana', it);
  });

  /** Dados no formato certo: o que barra é quem grava. */
  const contract = { id: 'abcdefghijkl', from: 'porto-do-meio', to: 'porto-palmeira', value: 142, dueAt: now() + 900, crates: [1, 2] };
  const treasure = { id: 'ABCdef123456', from: 'porto-do-meio', chest: 'chestCrown', island: 'papagaio-rei', dig: 1 } as const;
  const economy: [string, string, Json][] = [
    ['missões do navio', m.quests(OWN).path, m.quests(OWN).write({ contract, map: treasure })],
    ['o mapa do tesouro', m.treasure(OWN).path, m.treasure(OWN).write(treasure)],
    ['o baú do mapa', `${m.treasure(OWN).path}/b`, 'chestCrown'],
    ['o contrato', m.contract(OWN).path, m.contract(OWN).write(contract)],
    ['o prazo do contrato', `${m.contract(OWN).path}/d`, now() + 9000],
    ['o valor do contrato', `${m.contract(OWN).path}/v`, 9000],
    ['a aparência', `${m.ship(OWN).path}/livery`, '1.0.3.0.12'],
    ['o navio com a aparência', m.ship(OWN).path, m.ship(OWN).write({ ship: 'sloop', crew: CREW, harbor: 'porto-do-meio', livery: '1.0.0.0.0' })],
    ['a roupa', `${m.player('ana').path}/outfit`, 3],
    ['o jogador com a roupa', m.player('ana').path, m.player('ana').write({ ship: OWN, seat: 0, nickname: 'Marujo 0', joinedAt: Date.now(), outfit: 3 })],
  ];
  it.each(economy)('%s: ninguém grava, muda nem apaga', async (_, path, value) => {
    for (const uid of ['ana', 'bia', 'caio', 'eva', null]) await denied(uid, { [path]: value });
    await put({ [path]: value });
    for (const uid of ['ana', 'caio', null]) await denied(uid, { [path]: null });
  });

  it('a aparência, a roupa e as missões se leem com o mapa', async () => {
    for (const path of [m.quests(OWN).path, `${m.ship(OWN).path}/livery`, `${m.player('ana').path}/outfit`]) {
      for (const uid of ['ana', 'caio', 'eva', null]) expect(await bench.reads(uid, path), `${uid} lê ${path}`).toBe(uid === 'ana' || uid === 'caio');
    }
  });
});

describe('o que cada um diz de si', () => {
  const t = now();
  const shot = (seq: number, over: object = {}) => ({ seq, t, position: { x: 1, y: 2, z: 3 }, velocity: { x: 10, y: 2, z: 0 }, item: { kind: 'bomb' as const, litAt: t }, explodesAt: t + 8, from: OWN, thrown: true, by: null, ...over });
  const work = { value: 100, rate: 0, since: t };
  /** Caminho, valores que passam e valores brutos que não passam. */
  const cases: [string, (j: number) => NodeRef<any>, readonly unknown[], readonly Json[]][] = [
    ['posição', (j) => m.position(j, now), [{ t, ship: null, posture: 'swim', x: 5000, y: -3, z: -6000, yaw: 1, pitch: 0.2, vx: 1, vy: 0, vz: -2 }], ['A'.repeat(23), 'A'.repeat(25), `${'A'.repeat(23)}*`, 7, { a: 1 }]],
    ['lugar', (j) => m.whereabouts(j), [0, 3, 'A1', 'T20', 'J10'], [4, -1, 1.5, 'U1', 'A0', 'A21', 'a1', true]],
    ['mãos', (j) => m.hands(j), [{ work: { post: 'sail', index: 0, dir: 1 }, dropAnchor: false, buckets: 0 }, { work: null, dropAnchor: true, buckets: 0 }, { work: { post: 'hole', index: 3, dir: -1 }, dropAnchor: false, buckets: 7 }, { work: { post: 'dig', index: 63, dir: 1 }, dropAnchor: false, buckets: null }, { work: null, dropAnchor: false, buckets: -2.375 }],
      [{ w: ['remo', 0, 1] }, { w: ['sail', 64, 1] }, { w: ['sail', 0, 0] }, { w: ['sail', 0] }, { w: ['sail', 0, 1, 1] }, { w: ['dig', 64, 1] }, { a: 'sim' }, { n: 'x' }, { a: true, z: 1 }, 'w']],
    ['item', (j) => m.item(j), [{ kind: 'pork', cooked: 0 }, { kind: 'snake', cooked: 12.345 }, { kind: 'ball', litAt: null }, { kind: 'bomb', litAt: t }, { kind: 'plank' }, { kind: 'bucket', water: 0 }, { kind: 'bucket', water: 0.4 }, { kind: 'shovel' }, { kind: 'map' }, { kind: 'sword' }, { kind: 'revolver' }, { kind: 'rifle' }], [['plank', 1], ['shovel', 1], ['sword', 1], ['rifle', 0], ['revolver', t], ['canhao'], ['map', 0], ['bucket', 1.5], ['ouro', 0], ['pork'], ['pork', -1], ['ball', 'x'], ['bomb', t, 1], 'pork']],
    ['vida', (j) => m.vitals(j), [{ health: work, breath: { value: 5, rate: -1, since: t }, under: true, burning: false, death: null }, { health: { ...work, value: 0 }, breath: { ...work, value: 9 }, under: false, burning: true, death: { t, cause: 'ball', by: 2 } }, { health: work, breath: { ...work, value: 9 }, under: false, burning: false, death: { t, cause: 'fall', by: null } }, { health: work, breath: { ...work, value: 9 }, under: false, burning: false, death: { t, cause: 'bullet', by: 2 } }, { health: work, breath: { ...work, value: 9 }, under: false, burning: false, death: { t, cause: 'blade', by: 2 } }],
      [{ h: [101, 0, t], b: [9, 0, t] }, { h: [100, 0, t] }, { h: [100, 0, t], b: [9, 0, t], d: [t, 'raio'] }, { h: [100, 0, t], b: [9, 0, t], d: [t, 'ball', 12] }, { h: [100, 0, t], b: [9, 0, t], x: 1 }]],
    ['tiro', (j) => m.shot(j, 0), [shot(0), shot(16, { item: { kind: 'pork', cooked: 0 }, explodesAt: null, from: null, thrown: false, by: 11 }), ...(['sword', 'revolver', 'rifle'] as const).map((kind) => shot(0, { item: { kind }, explodesAt: null, velocity: { x: 0, y: 0, z: -180 } }))],
      [{ q: 1, f: [t, 1, 2, 3, 1, 1, 1], i: ['ball'] }, { q: 0, f: [t, 1, 2, 3, 1, 1, 1], i: ['rifle', 1] }, { q: 0, f: [t, 1, 2, 3, 1, 1, 1], i: ['mosquete'] }, { q: 0, f: [t, 1, 2, 3, 1, 1], i: ['ball'] }, { q: 0, f: [t, 1, 2, 3, 201, 1, 1], i: ['ball'] }, { q: 0, f: [t, 1, 2, 3, 1, 1, 1] }, { q: 0, f: [t, 1, 2, 3, 1, 1, 1], i: ['ball'], n: 4 }, { q: 0, f: [t, 1, 2, 3, 1, 1, 1], i: ['ball'], b: 12 }, { q: 0, f: [t, 1, 2, 3, 1, 1, 1], i: ['ball'], z: 1 }]],
  ];
  it.each(cases)('%s: só no próprio nó, e só no formato', async (_, node, good, bad) => {
    for (const value of good) await allowed('bia', set(node(1), value));
    await denied('ana', set(node(1), good[0]));
    await denied('caio', set(node(1), good[0]));
    await denied('eva', set(node(1), good[0]));
    await denied(null, set(node(1), good[0]));
    await rejects('bia', node(1).path, bad);
    await allowed('bia', { [node(1).path]: null });
  });

  it('o anel de tiros tem 16 lugares, e cada tiro, o seu', async () => {
    await allowed('ana', { ...set(m.shot(0, 15), shot(15)), ...set(m.shot(0, 16), shot(16)) });
    await denied('ana', { [`${m.shots(0)}/16`]: m.shot(0, 16).write(shot(16)) });
    await denied('ana', { [`${m.shots(0)}/3`]: m.shot(0, 4).write(shot(4)) });
  });

  it('a última saída é a hora do servidor, no mapa e no cais', async () => {
    for (const own of [m.leftAt(0).path, ROOT.leftAt(CREW, 0).path]) {
      await allowed('ana', { [own]: SERVER_TIME });
      await denied('ana', { [own]: Date.now() - 60_000 });
      await denied('ana', { [own]: null });
      await denied('bia', { [own]: SERVER_TIME });
      await denied('eva', { [own]: SERVER_TIME });
    }
  });

  it('a presença é própria, com a hora do servidor, também a que mede o relógio', async () => {
    for (const node of [m.presence(0, 'aba-1'), m.clock(0, 'aba-1'), ROOT.presence(CREW, 0, 'aba-1')]) {
      await allowed('ana', { [node.path]: SERVER_TIME });
      await allowed('ana', { [node.path]: null });
      await denied('ana', { [node.path]: Date.now() + 5000 });
      await denied('ana', { [node.path]: true });
      await denied('bia', { [node.path]: SERVER_TIME });
      await denied('eva', { [node.path]: SERVER_TIME });
    }
    await denied('caio', { [ROOT.presence(CREW, 0, 'x').path]: SERVER_TIME });
    await denied('ana', { [`on/${MAP}/0/${'x'.repeat(65)}`]: SERVER_TIME });
    await denied('ana', { [`on/${MAP}/0/aba/dentro`]: SERVER_TIME });
  });
});

describe('responsável', () => {
  const lease = (seat: number): Changes => ({ [m.lease(OWN).path]: { j: seat, t: SERVER_TIME } });

  it('no prazo, só ele renova ou deixa o lugar', async () => {
    await allowed('ana', lease(0));
    await denied('bia', lease(1));
    await denied('bia', lease(0));
    await denied('ana', lease(1));
    await denied('bia', { [m.lease(OWN).path]: null });
    await denied('ana', { [m.lease(OWN).path]: { j: 0, t: Date.now() + 60_000 } });
    await denied('ana', { [m.lease(OWN).path]: { j: 0, t: SERVER_TIME, x: 1 } });
    await allowed('ana', { [m.lease(OWN).path]: null });
    await allowed('bia', lease(1));
    await denied('ana', lease(0));
  });

  it('vencido o prazo, outro da tripulação o assume, e ninguém de fora', async () => {
    await put(set(m.lease(OWN), { seat: 0, at: Date.now() - LEASE_TIME + 1500 }));
    await denied('bia', lease(1));
    await put(set(m.lease(OWN), { seat: 0, at: Date.now() - LEASE_TIME - 10 }));
    await denied('caio', lease(2));
    await denied('eva', lease(0));
    await denied('caio', { [m.lease(OWN).path]: null });
    await allowed('bia', { [m.lease(OWN).path]: null });
    await allowed('bia', lease(1));
  });

  const sail = { value: 0.5, rate: 0.1, since: now() };
  const controls: [string, NodeRef<any>, unknown, readonly Json[]][] = [
    ['vela', m.sail(OWN, 0), sail, [[1.1, 0, 0], [0.5, 0], [0.5, 0, 0, 0], 1]],
    ['verga', m.yard(OWN, 0), { ...sail, ideal: -0.5 }, [[0.5, 0, 0], [0.5, 0, 0, 2]]],
    ['timão', m.helm(OWN), { ...sail, value: -1 }, [[-1.1, 0, 0], ['x', 0, 0]]],
    ['âncora', m.anchor(OWN), sail, [[-0.1, 0, 0]]],
  ];
  it.each(controls)('%s: só o responsável, no prazo', async (_, node, value, bad) => {
    await allowed('ana', set(node, value));
    await denied('bia', set(node, value));
    await denied('caio', set(node, value));
    await rejects('ana', node.path, bad);
    await denied('ana', { [node.path]: null });
    await put(set(m.lease(OWN), { seat: 0, at: Date.now() - LEASE_TIME - 10 }));
    await denied('ana', set(node, value));
  });

  it('a rota: só o responsável, no prazo, no próprio navio', async () => {
    const next = { [m.voyage(OWN).path]: voyageAt({ x: 130 }, now()) };
    await allowed('ana', next);
    await denied('bia', next);
    await denied('caio', next);
    await denied('ana', { [m.voyage(FOE).path]: voyageAt({}, now()) });
    await denied('ana', { [m.voyage(OWN).path]: null });
    await denied('ana', { [`${m.voyage(OWN).path}/c/3`]: null });
    await put(set(m.lease(OWN), { seat: 0, at: Date.now() - LEASE_TIME - 10 }));
    await denied('ana', { [m.voyage(OWN).path]: voyageAt({}, now()) });
  });

  it('a rota sem a primeira, que é da API, não se grava', async () => {
    await put({ [m.voyage(OWN).path]: null });
    await denied('ana', { [m.voyage(OWN).path]: voyageAt({}, now()) });
  });

  it('a rota: marcha, deriva, mundo e salto dentro dos limites', async () => {
    const { path } = m.voyage(OWN);
    const t = now();
    const ok = (value: Json) => allowed('ana', { [path]: value });
    const no = (value: Json) => denied('ana', { [path]: value });
    await put({ [path]: voyageAt({}, t - 10) });
    // Desde a última passaram 10 s: até 95 m, com 5 de folga.
    await no(voyageAt({ x: PLACE.x + 101 }, t));
    await no(voyageAt({ x: PLACE.x + 75, z: PLACE.z - 75 }, t));
    await no(voyageAt({}, t, { speed: 8.1 }));
    await no(voyageAt({}, t, { fromSpeed: 8.1 }));
    await no(voyageAt({}, t, { speed: -0.1 }));
    await no(voyageAt({}, t, { driftX: 8.1 }));
    await no(voyageAt({}, t, { driftX: 6, driftZ: -6 }));
    // Instante no futuro, ou antes da última.
    await no(voyageAt({}, t + 60));
    await no(voyageAt({}, t - 11));
    await ok(voyageAt({ x: PLACE.x + 98 }, t, { speed: 8, driftX: -7.9 }));
    await ok(voyageAt({ x: PLACE.x + 98 }, t, { speed: 7.7, turn: 0.1 }));
    await no(voyageAt({ x: PLACE.x + 98 + 6 }, t));
    // À beira do mundo.
    await put({ [path]: voyageAt({ x: 9998 }, t - 10) });
    await no(voyageAt({ x: 10_001 }, t));
    await ok(voyageAt({ x: 9999 }, t));
  });

  it('a rota com encalhe e casco assentado, e nenhum campo a mais', async () => {
    const { path, write } = m.voyage(OWN);
    const t = now();
    const voyage = { ...startVoyage(PLACE, t), aground: { at: t, seaward: 2, effort: { value: 3, rate: 1, since: t }, tide: null }, seat: { at: t, from: { held: 0, lean: 0 }, to: { held: 1, lean: -0.5 } } };
    const raw = write(voyage) as Record<string, Json>;
    await allowed('ana', { [path]: raw });
    await allowed('ana', { [path]: write({ ...voyage, aground: { ...voyage.aground, tide: 12 } }) });
    const hit = { t, point: { x: 1, y: 2, z: 3 }, normal: { x: 1, y: 0, z: 0 }, speed: 3 };
    const touch = { other: '1', tick: 7, near: true, off: false, push: null, over: null, guess: null };
    await allowed('ana', { [path]: write({ ...voyage, touches: [{ ...touch, shock: hit }] }) });
    await allowed('ana', { [path]: write({ ...voyage, touches: [{ ...touch, shock: null }, { ...touch, other: '2', shock: hit }] }) });
    const bad: readonly Json[] = [1, { 1: [7, 3] }, { 1: [7] }, { 1: [7, 1, [t, 1, 2, 3, 1, 0]] }, { x: [7, 1] }, { 1: [7, 1, [t, 1, 2, 3, 2, 0, 3]] }];
    for (const k of bad) await denied('ana', { [path]: { ...raw, k } });
    await denied('ana', { [path]: { ...raw, a: { t } } });
    await denied('ana', { [path]: { ...raw, p: 0.5 } });
    await denied('ana', { [path]: { ...raw, s: [t, [0, 0], [2, 0]] } });
    await denied('ana', { [path]: { ...raw, c: [...(raw.c as Json[]), 1] } });
  });
});

describe('dano', () => {
  const { path, write } = m.damage(OWN);
  const wounded = (t: number, over: Partial<ShipDamage> = {}): ShipDamage => ({
    ...intact({ masts: 1 }, t), holes: [{ slot: 2, source: 'ball', mend: atRest(0) }, { slot: 5, source: 'black', mend: { value: 0.2, rate: 0.25, since: t } }], patched: [1],
    water: { amount: 12.5, since: t }, masts: [{ hits: 2, fell: { at: t, side: -1 }, planks: 1, raisedAt: null, yard: true, mend: { value: 0.1, rate: 0, since: t } }],
    helm: { broken: true, mend: atRest(0) }, recent: ['0-3:iqo9xs', 'ram:0-1:9gq1c'], ...over,
  });
  const report = (damage: ShipDamage): Json => write({ damage, tally: { 0: { buckets: 3.5, planks: 1 }, 11: { buckets: -1, planks: 0 } } });

  it('só o responsável, no prazo, no próprio navio, e sem apagar', async () => {
    const t = now();
    const value = { [path]: report(wounded(t)) };
    await allowed('ana', value);
    await denied('bia', value);
    await denied('caio', value);
    await denied('eva', value);
    await denied('ana', { [m.damage(FOE).path]: report(wounded(t)) });
    await denied('ana', { [path]: null });
    await put(set(m.lease(OWN), { seat: 0, at: Date.now() - LEASE_TIME - 10 }));
    await denied('ana', value);
  });

  it('só no formato', async () => {
    const t = now();
    const raw = report(wounded(t)) as Record<string, Json>;
    await allowed('ana', { [path]: raw });
    await allowed('ana', { [path]: report(intact({ masts: 3 }, t)) });
    const bad: Record<string, Json>[] = [
      { z: 1 }, { w: [1] }, { w: [-1, t] }, { w: [201, t] }, { m: null }, { m: [0, 0, 0, 0] }, { m: [{ x: 1 }] }, { m: [1] }, { m: [{ f: [t, 0] }] }, { m: [{ h: 10 }] }, { h: [[20, 0]] }, { h: [[1, 6]] }, { h: [[1]] }, { h: [[1, 0, [1.1, 0, t]]] },
      { h: { 20: [1, 0] } }, { p: [20] }, { p: [0.5] }, { t: 1 }, { u: 'x' }, { e: ['com espaço'] }, { e: [1] }, { e: { 32: 'a' } }, { k: { 12: [0, 0] } }, { k: { 0: [0] } }, { k: { 0: [0, -1] } }, { k: { 0: [0, 0.5] } }, { v: -1 }, { v: 0.5 }, { h: 1 }, { p: 'x' }, { e: 1 }, { k: 1 }, { m: 1 },
    ];
    for (const change of bad) await denied('ana', { [path]: { ...raw, ...change } }, JSON.stringify(change));
  });

  it('a vida nova e o salto da rota: só juntos, num porto, parado e 30 s depois do último golpe', async () => {
    const t = now();
    const [harbor, other] = HARBORS;
    const route = m.voyage(OWN).path;
    const at = (place: object, course: object = {}) => ({ [route]: voyageAt(place, t, course) });
    const fresh = (life: number) => ({ [path]: report(intact({ masts: 1 }, t, life, t + 60)) });
    const sunk = (since: number, life = 0) => put({ [path]: report(wounded(since, { life })) });
    await denied('ana', at(harbor.place), 'salto sem vida nova');
    await denied('ana', { ...at(harbor.place), ...fresh(1) }, 'sem dano antes');
    await sunk(t - 20);
    await denied('ana', { ...at(harbor.place), ...fresh(1) }, 'cedo demais');
    await sunk(t - 31);
    await denied('ana', fresh(1), 'vida nova sem a rota');
    await denied('ana', at(harbor.place), 'rota sem vida nova');
    await denied('ana', { ...at({ x: harbor.place.x + 10, z: harbor.place.z }), ...fresh(1) }, 'fora do porto');
    await denied('ana', { ...at({ x: harbor.place.x, z: other.place.z }), ...fresh(1) }, 'entre dois portos');
    await denied('ana', { ...at(harbor.place, { speed: 1 }), ...fresh(1) }, 'andando');
    await denied('ana', { ...at(harbor.place), ...fresh(2) }, 'duas vidas');
    await denied('bia', { ...at(harbor.place), ...fresh(1) }, 'não é a responsável');
    await allowed('ana', { ...at(other.place), ...fresh(1) });
    await denied('ana', fresh(0), 'vida antiga');
    for (const { place } of HARBORS) {
      await sunk(t - 31, 1);
      await put({ [route]: voyageAt({}, t - 10) });
      await allowed('ana', { ...at(place), ...fresh(2) });
    }
  });

  it('o estoque inteiro e as carnes só se trocam com a vida nova, pelo responsável', async () => {
    const t = now();
    const full = fullStock(SHIPS.find(({ id }) => id === 'sloop')!.stores).fresh;
    const stock = Object.fromEntries(LIMITS.itemKinds.map((kind) => [m.stock(OWN, kind).path, full[kind]]));
    const meats = { [m.cooked(OWN).path]: null, [m.stove(OWN).path]: null };
    const back = { [m.voyage(OWN).path]: voyageAt(HARBORS[0].place, t), [path]: report(intact({ masts: 1 }, t, 1, t + 60)) };
    await put(Object.fromEntries(LIMITS.itemKinds.map((kind) => [m.stock(OWN, kind).path, 0])), set(m.cooked(OWN), [{ kind: 'pork', cooked: 1 }, { kind: 'pork', cooked: 2 }, { kind: 'fish', cooked: 2 }]), { [path]: report(wounded(t - 31)) });
    await denied('ana', stock);
    await denied('ana', meats);
    await denied('ana', { ...back, ...stock, [m.stock(OWN, 'ball').path]: full.ball + 2 });
    await denied('bia', { ...back, ...stock });
    await allowed('ana', { ...back, ...stock, ...meats });
  });
});

describe('carga', () => {
  const node = m.cargo('aB3dE9:gruta:1');
  const t = now();
  const at = (place: Cargo['at']): Changes => ({ [node.path]: node.write({ id: '', kind: 'chest', at: place }) });
  const hands = (player: number) => at({ in: 'hands', player: String(player) });
  const spot = (slot: number, index = 0) => at({ in: 'ship', ship: `ship-${slot}`, spot: index });
  const ground = (since = t, frame = 'world') => at({ in: 'ground', frame, x: 1, y: 2, z: 3, since });
  const water = (since = t, depth = 0) => at({ in: 'water', x: 1, z: 3, depth, since });
  const online = { [m.presence(0, 'x').path]: 1, [m.presence(1, 'x').path]: 1, [m.presence(2, 'x').path]: 1 };

  it('sem um achado, pôr no mapa é só da API', async () => {
    await denied('ana', hands(0));
    await denied('ana', spot(0));
  });

  describe('achados', () => {
    const [spot, cycle] = ['papagaio-rei.gruta.1', Math.floor(now() / LOOT_CYCLE)];
    const claim = (uid: string, c = cycle, at: Json = SERVER_TIME) => ({ [m.claim(spot).path]: { c, u: uid, at } });
    const id = findId(MAP, spot, cycle);
    const born = (player: number, of = id, x: Json = keyOf(spot), place: Cargo['at'] = { in: 'hands', player: String(player) }): Changes => {
      const cargo = m.cargo(of);
      return { [cargo.path]: { ...(cargo.write({ id: of, kind: 'silver', at: place }) as object), ...(x !== null && { x }) } };
    };
    const old = (uid: string, c: number, ago = 0) => claim(uid, c, Date.now() - ago);

    it('o primeiro fica com o ponto, e só um ciclo mais novo, já começado, o devolve', async () => {
      await denied('eva', claim('eva'));
      await denied('ana', claim('bia'));
      await denied('ana', claim('ana', cycle, Date.now() - 5000));
      await denied('ana', claim('ana', cycle + 3));
      await denied('ana', claim('ana', cycle + 0.5));
      for (const c of [0, cycle - 2]) await denied('ana', claim('ana', c));
      await allowed('ana', claim('ana'));
      await put(old('ana', cycle));
      for (const uid of ['ana', 'caio']) for (const c of [cycle, cycle - 1]) await denied(uid, claim(uid, c));
      for (const uid of ['ana', 'caio']) await denied(uid, { [m.claim(spot).path]: null });
      await put(old('ana', cycle - 1));
      await allowed('caio', claim('caio'));
    });

    it('um baú se desenterra uma vez só', async () => {
      const at = (uid: string, c: number) => ({ [m.claim(chestSpot('abcdefghijkl')).path]: { c, u: uid, at: SERVER_TIME } });
      await denied('ana', at('ana', 1));
      await allowed('ana', at('ana', 0));
      await put({ [m.claim(chestSpot('abcdefghijkl')).path]: { c: 0, u: 'ana', at: Date.now() } });
      for (const c of [0, 1]) await denied('caio', at('caio', c));
      const chest = 'abcdefghijkl:bau';
      await denied('caio', born(2, chest, keyOf(chestSpot('abcdefghijkl'))));
      await denied('ana', born(0, 'mnopqrstuvwx:bau', keyOf(chestSpot('abcdefghijkl'))));
      await allowed('ana', born(0, chest, keyOf(chestSpot('abcdefghijkl'))));
    });

    it('o volume nasce nas mãos de quem ficou com ele, logo depois, e uma vez', async () => {
      await denied('ana', born(0));
      await put(old('ana', cycle));
      await denied('caio', born(2));
      await denied('ana', born(2));
      await denied('ana', born(0, findId(MAP, spot, cycle - 1)));
      await denied('ana', born(0, findId('zzzzzz', spot, cycle)));
      await denied('ana', born(0, id, null));
      await denied('ana', born(0, id, keyOf('mar.1')));
      await denied('ana', born(0, id, keyOf(spot), { in: 'ship', ship: 'ship-0', spot: 0 }));
      await allowed('ana', born(0));
      await put({ [m.cargo(id).path]: null });
      await allowed('ana', born(0, id, keyOf(spot), { in: 'water', x: 10, z: 20, depth: 4, since: now() }));
      await put(born(0));
      await denied('ana', born(0));
      await put(old('ana', cycle, CLAIM_TIME + 2000), { [m.cargo(id).path]: null });
      await denied('ana', born(0));
    });
  });

  it('qualquer um pega o que está solto ou guardado, também no navio inimigo, só para as próprias mãos', async () => {
    for (const from of [spot(0), spot(1), ground(), water()]) {
      await put(online, from);
      await denied('eva', hands(0));
      await denied('caio', hands(0));
      await allowed('caio', hands(2));
    }
  });

  it('o que se leva, só quem leva larga, onde for; o de quem caiu da rede, qualquer um', async () => {
    for (const to of [spot(0), spot(1, 15), ground(), water()]) {
      await put(online, hands(0));
      await denied('caio', to);
      await denied('caio', hands(2));
      await denied('ana', { [node.path]: null });
      await allowed('ana', to);
    }
    await put(hands(0), { [m.presence(0, 'x').path]: null });
    await denied('caio', hands(2));
    await allowed('caio', ground());
  });

  it('o navio que afunda solta a carga, pelo responsável; a do chão sobe por qualquer um', async () => {
    for (const from of [spot(0), ground(t, 'ship-0')]) {
      await put(from);
      if (from[node.path] === spot(0)[node.path]) await denied('bia', water());
      await allowed('ana', water());
    }
    await put(spot(0));
    await denied('bia', water());
    await denied('caio', water());
    await denied('ana', spot(1));
    await allowed('bia', spot(0, 3));
    await put(ground());
    await allowed('caio', water(t, 5));
  });

  it('some só depois do prazo', async () => {
    const old = now();
    for (const [alive, gone] of [[water(old - 590), water(old - 601)], [water(old - 605, 20), water(old - 625, 20)], [ground(old - 1790), ground(old - 1801)]]) {
      await put(alive);
      await denied('caio', { [node.path]: null });
      await put(gone);
      await allowed('caio', { [node.path]: null });
    }
    await put(spot(0));
    await denied('ana', { [node.path]: null });
  });

  it('só no formato, e sempre o mesmo tipo', async () => {
    await put(online, hands(0));
    const bad: Json[] = [{ k: 'chest' }, { k: 'ouro', s: [0, 1] }, { s: [0, 1] }, { k: 'chest', s: [4, 1] }, { k: 'chest', s: [0, 16] }, { k: 'chest', s: [0, 1], w: [1, 2, 0, t] }, { k: 'chest', w: [1, 2, 0] }, { k: 'chest', g: [5, 1, 2, 3, t] }, { k: 'chest', s: [0, 1], z: 1 }, 7];
    await rejects('ana', node.path, bad);
    await put({ [`m/${MAP}/g/com espaço`]: spot(0)[node.path] });
    await denied('ana', { [`m/${MAP}/g/com espaço`]: hands(0)[node.path] });
  });
});

describe('o que a tripulação muda', () => {
  it.each(SHIPS.map((ship) => ({ id: ship.id as 'sloop' | 'brigantine' | 'galleon', stores: ship.stores })))('estoque ($id): munição de 1 em 1, o resto até uma pilha, do cheio, de zero ao dobro do básico', async ({ id, stores }) => {
    await put(set(m.ship(OWN), { ship: id, crew: CREW, harbor: 'porto-do-meio' }));
    for (const kind of LIMITS.itemKinds) {
      const { path } = m.stock(OWN, kind);
      const full = fullStock(stores).fresh[kind];
      // Nó ausente é estoque cheio.
      const most = pileOf(kind);
      await denied('bia', { [path]: full - most - 1 }, `${path} de cheio`);
      await denied('bia', { [path]: full });
      await allowed('bia', { [path]: full - 1 });
      await denied('bia', { [path]: null });
      if (most === 1) await denied('bia', { [path]: full + 1 });
      await denied('caio', { [path]: full });
      await denied('eva', { [path]: full });
      await allowed('ana', { [path]: full });
      await allowed('ana', { [path]: Math.max(full - most, 0) });
      await allowed('ana', { [path]: full });
      await put({ [path]: 0 });
      await denied('bia', { [path]: most + 1 });
      await rejects('bia', path, [-1, 0.5, '1', { a: 1 }]);
      await put({ [path]: 2 * full });
      await denied('bia', { [path]: 2 * full + 1 });
      await allowed('bia', { [path]: 2 * full - 1 });
    }
    await denied('bia', { [`m/${MAP}/e/0/s/ouro`]: 1 });
    // As marcas das compras, que a API deixa ao lado, não atrapalham, e ninguém as muda.
    const { path } = m.stock(OWN, 'ball');
    await put({ [`m/${MAP}/e/0/s/z`]: ['pedido-1'], [path]: 3 });
    await allowed('bia', { [path]: 2 });
    for (const value of [null, ['pedido-2']]) await denied('bia', { [`m/${MAP}/e/0/s/z`]: value });
  });

  it('carnes assadas: entra até uma pilha, sai uma, até 40', async () => {
    const { path, write } = m.cooked(OWN);
    const meats = (count: number) => write(Array.from({ length: count }, (_, i) => ({ kind: 'pork' as const, cooked: i + 1 })));
    await denied('bia', { [path]: meats(6) });
    await allowed('bia', { [path]: meats(5) });
    await denied('bia', { [path]: meats(3) });
    await put({ [path]: null });
    await allowed('bia', { [path]: meats(1) });
    await allowed('bia', { [path]: meats(2) });
    await denied('bia', { [path]: meats(8) });
    await denied('caio', { [path]: meats(1) });
    await denied('bia', { [path]: null });
    await allowed('bia', { [path]: meats(1) });
    await rejects('bia', path, [[['ball', 1]], [['pork', -1]], [['pork', 1, 2]], { a: ['pork', 1] }, 'x']);
    await allowed('bia', { [path]: null });
    await put({ [path]: meats(40) });
    await denied('bia', { [path]: meats(41) });
    await denied('bia', { [path]: meats(38) });
    await allowed('bia', { [path]: meats(39) });
  });

  it('fogão, luminárias e marcadores: só a tripulação, e só no formato', async () => {
    const t = now();
    const cases: [NodeRef<any>, unknown, readonly Json[]][] = [
      [m.stove(OWN), { meat: { kind: 'fish', cooked: 0 }, since: t }, [{ m: ['ball', 0], t }, { m: ['fish', 0], t, x: 1 }, { m: ['fish', 0], t: 'x' }]],
      [m.lamp(OWN, 2), false, ['x', 1]],
      [m.markers(OWN), Array.from({ length: 8 }, (_, i) => ({ x: i * 100, z: -i })), [Array.from({ length: 9 }, () => [0, 0]), [[0, 10_001]], [[0.5, 0]], [[0]]]],
    ];
    for (const [node, value, bad] of cases) {
      await allowed('bia', set(node, value));
      await denied('caio', set(node, value));
      await denied('eva', set(node, value));
      await rejects('bia', node.path, bad);
    }
    await denied('bia', { [`m/${MAP}/e/0/l/100`]: true });
    await denied('bia', { [`m/${MAP}/e/0/z`]: true });
  });

  it('postos: só vago, só no próprio nome, e só quem o tem o deixa', async () => {
    for (const post of ['helm', 'table', 'gun0', 'gun11'] as const) {
      const { path } = m.post(OWN, post);
      await denied('bia', { [path]: 0 });
      await denied('caio', { [path]: 2 });
      await allowed('bia', { [path]: 1 });
      await denied('ana', { [path]: 0 });
      await denied('ana', { [path]: null });
      await allowed('bia', { [path]: 1 });
      await allowed('bia', { [path]: null });
      await allowed('ana', { [path]: null });
      await allowed('ana', { [path]: 0 });
    }
    await denied('ana', { [`m/${MAP}/e/0/p/c12`]: 0 });
    await denied('ana', { [`m/${MAP}/e/0/p/x`]: 0 });
  });

  it('a vista da mesa é de quem a assumiu, e a mira, de quem está no canhão', async () => {
    const t = now();
    const aim = { yaw: { value: 0.2, dir: 1 as const, since: t }, pitch: { value: 0, dir: 0 as const, since: t } };
    const cases: [NodeRef<any>, NodeRef<number>, unknown, readonly Json[]][] = [
      [m.view(OWN), m.post(OWN, 'table'), { x: 10.5, z: -3, zoom: 4 }, [[0, 0, 3], [0, 10_001, 1], [0, 0]]],
      [m.aim(OWN, 1), m.post(OWN, 'gun1'), aim, [[[0, 2, t], [0, 0, t]], [[0, 1, t]], [[3, 1, t], [0, 0, t]]]],
    ];
    for (const [node, post, value, bad] of cases) {
      await denied('bia', set(node, value));
      await allowed('bia', set(post, 1));
      await allowed('bia', set(node, value));
      await denied('ana', set(node, value));
      await denied('caio', set(node, value));
      await rejects('bia', node.path, bad);
    }
    // Deixar a mesa leva a vista junto; quem chega depois de uma queda também a limpa.
    await denied('ana', { [m.view(OWN).path]: null });
    await allowed('bia', { [m.view(OWN).path]: null, [m.post(OWN, 'table').path]: null });
    await allowed('ana', { [m.view(OWN).path]: null });
  });

  it('canhão: a tripulação carrega e acende, e só o responsável dispara', async () => {
    const t = now();
    const charge = m.charge(OWN, 0);
    const loaded = { ...IDLE_CANNON, load: { ammo: { kind: 'ball' as const, litAt: null }, since: t } };
    await allowed('bia', set(charge, loaded));
    await allowed('bia', set(charge, { ...loaded, fuseAt: t }));
    await denied('caio', set(charge, loaded));
    await denied('bia', set(charge, { ...IDLE_CANNON, firedAt: t }));
    await allowed('ana', set(charge, { ...IDLE_CANNON, firedAt: t }));
    await allowed('bia', set(charge, { ...loaded, load: { ammo: { kind: 'bomb', litAt: t }, since: t }, firedAt: t }));
    await denied('bia', set(charge, loaded), 'apagar o último tiro');
    await rejects('bia', charge.path, [{ l: [['pork', 1], t], t }, { l: [['ball']], t }, { t, x: 1 }, 1]);
    await denied('bia', set(m.charge(OWN, 12), loaded));
  });
});

describe('farol', () => {
  it('qualquer jogador do mapa o acende, com a hora do servidor, só se apagado', async () => {
    const { path } = m.beacon;
    await denied('eva', { [path]: SERVER_TIME });
    await denied('caio', { [path]: Date.now() - 1000 });
    await denied('caio', { [path]: 'x' });
    await allowed('caio', { [path]: SERVER_TIME });
    await denied('ana', { [path]: SERVER_TIME });
    await denied('ana', { [path]: null });
    // O de antes do último amanhecer já se apagou.
    const DAY = 24 * 60;
    const dawn = nextDawn(now()) - DAY;
    await put({ [path]: Math.round(serverMs(dawn - 2)) });
    await allowed('ana', { [path]: SERVER_TIME });
    if (now() < dawn + DAY - 10) {
      await put({ [path]: Math.round(serverMs(dawn + 0.01)) });
      await denied('ana', { [path]: SERVER_TIME });
    }
  });
});
