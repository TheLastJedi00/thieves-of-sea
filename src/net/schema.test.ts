import { describe, expect, it } from 'vitest';
import { aim, IDLE_CANNON, lightFuse, load } from '../combat/cannon';
import { createControls, haulSail } from '../controls/ship-controls';
import { startVoyage } from '../controls/voyage';
import { atRest } from '../controls/work';
import { EMPTY_STOVE } from '../items/galley';
import { STOCK_KINDS } from '../items/items';
import type { Cargo } from '../cargo/cargo';
import { intact } from '../damage/damage';
import { shipModel } from '../ships/ship-model';
import { createVitals, healthAt, hurt } from '../player/vitals';
import { changeDrift, changeSpeed, changeTurn, courseAt } from '../sea/ship-motion';
import { SHIPS } from '../ships';
import { ISLANDS } from '../world/islands';
import { harborOf } from '../world/places';
import type { Json } from './codec';
import {
  findFrom, findId,
  CODE_ALPHABET, CREW_SIZE, IDLE_HANDS, isHeld, isTimely, keyOf, LEASE_TIME, mapNodes, MAX_PLAYERS, messageBytes, reportVitals, restoreVitals, ROOT, seaTime, serverMs, settled, SHOT_RING, shotId,
  type DamageReport, type NodeRef, type ShotReport,
} from './schema';
import { toJson, toTree, splitPath } from './tree';

const NOW = 31_536_000.123;
const SERVER = serverMs(NOW);
const m = mapNodes('aB3dE9');
/** Escreve, passa pelo banco e lê. */
const stored = <T>(ref: NodeRef<T>, value: T): Json => toJson(toTree(ref.write(value)));
const trip = <T>(ref: NodeRef<T>, value: T): T | null => ref.read(stored(ref, value));

const course = changeDrift(changeTurn(changeSpeed(startVoyage({ x: 1234.5678, z: -4321.1234, heading: 12.345678 }, NOW - 60).course, 7.65432, NOW - 50), 0.0512345, NOW - 40), 0.21, -0.13, NOW - 30);
const voyage = settled(m.voyage(0), { course, tick: Math.floor(NOW * 20), aground: null });
const aground = { at: NOW - 3, seaward: 1.234, effort: { value: 2, rate: 0.5, since: NOW - 1 }, tide: null };
const seating = { at: NOW - 3, from: { held: 0, lean: 0 }, to: { held: 1, lean: -0.069813 } };
const shot: ShotReport = { seq: 21, t: NOW, position: { x: 1000.12, y: 4.51, z: -2000.45 }, velocity: { x: 60.12, y: 12.55, z: -30.43 }, item: { kind: 'bomb', litAt: NOW - 2 }, explodesAt: NOW + 6, from: 2, thrown: false, by: 11 };
const berth = { crew: 'abcdefghijkl', ship: 'galleon', seats: [0, 1, 2, 3], harbor: 'porto-do-meio', reservedAt: SERVER } as const;
const member = { nickname: 'Zé da Proa', place: 0, joinedAt: SERVER };

const sound = intact({ masts: 3 }, NOW);
const wounded: DamageReport = {
  damage: {
    life: 2, holes: [{ slot: 3, source: 'ball', mend: atRest(0) }, { slot: 11, source: 'black', mend: { value: 0.25, rate: 0.166667, since: NOW } }], patched: [0, 7], water: { amount: 12.345, since: NOW },
    masts: [sound.masts[0], { ...sound.masts[0], hits: 1, yard: true }, { hits: 3, fell: { at: NOW - 9, side: -1 }, planks: 1, raisedAt: null, yard: false, mend: { value: 0.5, rate: 0, since: NOW } }],
    helm: { broken: true, mend: atRest(0) }, truceUntil: NOW + 60, recent: ['3-18:iqo9xs', 'ram:0-2:9gq1c'],
  },
  tally: { 0: { buckets: 12.5, planks: 3 }, 11: { buckets: -1, planks: 0 } },
};
const volume = (at: Cargo['at']): Cargo => ({ id: 'x', kind: 'chest', at });

const SAMPLES: readonly (readonly [name: string, ref: NodeRef<any>, values: readonly unknown[]])[] = [
  ['vagas', ROOT.slots, [{}, { aB3dE9: { version: 1, createdAt: SERVER, ships: { 0: berth, 1: berth } }, zzzzzz: { version: 2, createdAt: SERVER, ships: { 3: berth } } }]],
  ['código', ROOT.code('ABC234'), ['abcdefghijkl']],
  ['saída do cais', ROOT.leftAt('abcdefghijkl', 3), [SERVER]],
  ['pedidos', ROOT.quota('u1'), [{ since: SERVER, requests: 3, wrongCodes: 0 }, { since: SERVER, requests: 9, wrongCodes: 2 }]],
  ['tripulação', ROOT.crew('abcdefghijkl'), [{ code: 'ABC234', ship: 'sloop', captain: 'u1', createdAt: SERVER, members: { u1: member }, sailing: null }, { code: 'ABC234', ship: 'sloop', captain: 'u1', createdAt: SERVER, members: { u1: member, u2: { ...member, place: 1 } }, sailing: { map: 'aB3dE9', slot: 0 } }]],
  ['presença', m.presence(11, 'c1'), [SERVER]],
  ['mapa', m.info, [{ version: 1, seed: 4_294_967_295, createdAt: SERVER }]],
  ['farol', m.beacon, [SERVER]],
  ['jogador', m.player('u1'), [{ ship: 0, seat: 0, nickname: 'Maré_9', joinedAt: SERVER }]],
  ['navio', m.ship(0), [{ ship: 'brigantine', crew: 'abcdefghijkl', harbor: 'porto-do-meio' }]],
  ['saída', m.leftAt(0), [SERVER]],
  ['lugar', m.whereabouts(3), [0, 3, 'A1', 'T20']],
  ['mãos', m.hands(0), [IDLE_HANDS, { work: { post: 'brace', index: 3, dir: -1 }, dropAnchor: false, buckets: null }, { work: null, dropAnchor: false, buckets: 0 }, { work: null, dropAnchor: true, buckets: 7 }, { work: null, dropAnchor: false, buckets: -0.125 }]],
  ['item', m.item(0), [{ kind: 'fish', cooked: 0 }, { kind: 'pork', cooked: 7.25 }, { kind: 'ball', litAt: null }, { kind: 'bomb', litAt: NOW }, { kind: 'plank' }, { kind: 'bucket', water: 0 }, { kind: 'bucket', water: 0.4 }, { kind: 'shovel' }, { kind: 'map' }, { kind: 'sword' }, { kind: 'revolver' }, { kind: 'rifle' }]],
  ['vida', m.vitals(0), [reportVitals(createVitals(), null), reportVitals({ ...createVitals(), under: true, burning: true }, null), reportVitals(hurt(createVitals(), 200, 'ball', NOW), 0), reportVitals(hurt(createVitals(), 200, 'fall', NOW), null), reportVitals(hurt(createVitals(), 200, 'bullet', NOW), 3), reportVitals(hurt(createVitals(), 200, 'blade', NOW), 3)]],
  ['tiro', m.shot(0, 21), [shot, { ...shot, from: null, thrown: true, item: { kind: 'snake', cooked: 3 }, explodesAt: null }, { ...shot, thrown: true, item: { kind: 'rifle' }, velocity: { x: -180, y: 0, z: 0.01 }, explodesAt: null }]],
  ['concessão', m.lease(0), [{ seat: 0, at: SERVER }]],
  ['rota', m.voyage(0), [voyage, { ...voyage, aground, seat: seating }, { ...voyage, aground: { ...aground, tide: 630_720_002 } }]],
  ['rota com contatos', m.voyage(2), [{ ...voyage, touches: [
    { other: '0', tick: 5, near: true, off: false, push: null, over: null, guess: null, shock: { t: NOW, point: { x: 2, y: 0.5, z: -7.25 }, normal: { x: 1, y: 0, z: 0 }, speed: 3.5 } },
    { other: '3', tick: 6, near: false, off: true, push: null, over: null, guess: null, shock: null },
  ] }]],
  ['dano', m.damage(0), [{ damage: sound, tally: {} }, { damage: intact({ masts: 1 }, NOW, 1, NOW + 60), tally: {} }, wounded]],
  ['volume', m.cargo('x'), [volume({ in: 'hands', player: '0' }), volume({ in: 'ship', ship: 'ship-0', spot: 0 }), volume({ in: 'ground', frame: 'world', x: 1, y: -2.5, z: 3, since: NOW }), volume({ in: 'ground', frame: 'ship-3', x: 1, y: 2.5, z: 3, since: NOW }), volume({ in: 'water', x: 1, z: 2, depth: 0, since: NOW })]],
  ['vela', m.sail(0, 0), [atRest(0), { value: 0.25, rate: -0.111111, since: NOW }]],
  ['verga', m.yard(0, 2), [{ ...atRest(0), ideal: 0 }, { value: -0.5, rate: 0.2, since: NOW, ideal: 0.333333 }]],
  ['timão', m.helm(0), [{ value: -1, rate: 0.416667, since: NOW }]],
  ['âncora', m.anchor(0), [atRest(1)]],
  ['estoque', m.stock(0, 'ball'), [0, 48]],
  ['carnes', m.cooked(0), [[], [{ kind: 'fish', cooked: 6.5 }, { kind: 'pork', cooked: 1 }]]],
  ['fogão', m.stove(0), [EMPTY_STOVE, { meat: { kind: 'chicken', cooked: 2 }, since: NOW }]],
  ['carga do canhão', m.charge(0, 0), [{ load: null, fuseAt: null, firedAt: null }, { load: { ammo: { kind: 'ball', litAt: null }, since: NOW }, fuseAt: NOW + 1, firedAt: NOW - 20 }]],
  ['mira', m.aim(0, 0), [{ yaw: IDLE_CANNON.yaw, pitch: IDLE_CANNON.pitch }, { yaw: { value: 0.12, dir: -1, since: NOW }, pitch: { value: -0.05, dir: 0, since: NOW } }]],
  ['luminária', m.lamp(0, 0), [true, false]],
  ['marcadores', m.markers(0), [[], [{ x: 0, z: 0 }, { x: -4999, z: 1234 }]]],
  ['vista', m.view(0), [{ x: 0, z: 12.5, zoom: 8 }]],
  ['posto', m.post(0, 'helm'), [0, 11]],
];

const JUNK: readonly unknown[] = [NaN, Infinity, 'x'.repeat(300), { a: { b: 1 } }, [[[]]], [null, 'z', {}], { __proto__: 1, 0: 'q' }, -1e12, () => 1];

describe.each(SAMPLES)('esquema: %s', (_name, ref, values) => {
  it('vai e volta pelo banco', () => {
    for (const value of values) expect(trip(ref, value)).toEqual(value);
  });
  it('arredondar de novo não muda nada', () => {
    for (const value of values) {
      const once = settled(ref, value);
      expect(settled(ref, once)).toEqual(once);
    }
  });
  it('dado estranho vale como ausente, sem lançar erro', () => {
    for (const junk of JUNK) expect([null, ref.read(null)]).toContainEqual(ref.read(junk));
  });
  it('só usa chaves que o RTDB aceita', () => {
    expect(() => splitPath(ref.path)).not.toThrow();
  });
});

describe('esquema', () => {
  it('conhece todos os navios, itens e portos do jogo', () => {
    expect(Object.keys(CREW_SIZE).sort()).toEqual(SHIPS.map(({ id }) => id).sort());
    for (const { stores, id } of SHIPS as readonly any[]) {
      const most = 2 * Math.max(stores.meat, stores.ball, stores.bomb);
      for (const kind of STOCK_KINDS) expect(trip(m.stock(0, kind), most), id).toBe(most);
    }
    const harbors = ISLANDS.filter((island) => harborOf(island));
    expect(harbors.length).toBeGreaterThanOrEqual(10);
    for (const { id } of harbors) expect(trip(m.ship(0), { ship: 'sloop', crew: 'abcdefghijkl', harbor: id })?.harbor).toBe(id);
  });

  it('a rota lida leva o navio ao mesmo lugar, por uma hora', () => {
    const read = trip(m.voyage(0), voyage)!;
    for (const later of [0, 60, 600, 3600]) {
      const [a, b] = [courseAt(course, NOW + later), courseAt(read.course, NOW + later)];
      expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeLessThan(0.05);
    }
  });

  it('recusa rota mais rápida que a de qualquer navio, deriva demais e lugar fora do mundo', () => {
    const { read, write } = m.voyage(0);
    for (const change of [{ speed: 8.1 }, { fromSpeed: -1 }, { driftX: 8.1 }, { x: 10_001 }, { z: NaN }]) {
      expect(read({ ...(write(voyage) as object), c: (write({ ...voyage, course: { ...course, ...change } }) as { c: Json }).c })).toBeNull();
    }
  });

  it('recusa valores fora do limite', () => {
    expect(m.stock(0, 'ball').read(-1)).toBeNull();
    expect(m.stock(0, 'ball').read(1.5)).toBeNull();
    expect(m.stock(0, 'ball').read(97)).toBeNull();
    expect(m.post(0, 'table').read(MAX_PLAYERS)).toBeNull();
    expect(m.sail(0, 0).read([1.2, 0, 0])).toBeNull();
    expect(m.whereabouts(0).read(4)).toBeNull();
    expect(m.whereabouts(0).read('U1')).toBeNull();
    expect(m.markers(0).read(Array.from({ length: 9 }, () => [0, 0]))).toBeNull();
    for (const bad of ['Zé', 'a'.repeat(17), 'a/b/c', '<b>x</b>']) expect(m.player('u').read({ n: 0, j: 0, k: bad, at: SERVER })).toBeNull();
    expect(ROOT.crew('x').read({ c: 'ABC10O', s: 'sloop', k: 'u1', at: SERVER })).toBeNull();
    expect(CODE_ALPHABET).not.toMatch(/[01OI]/);
  });

  it('a aparência e a roupa chegam com o navio e com o jogador, e uma estranha não esconde o resto', () => {
    expect(m.voyage(0).read({ ...(m.voyage(0).write(voyage) as object), g: 2 })).not.toBeNull();
    const ship = { ship: 'sloop', crew: 'abcdefghijkl', harbor: 'x' } as const;
    const ana = { ship: 0, seat: 1, nickname: 'Ana', joinedAt: SERVER } as const;
    expect(trip(m.ship(0), { ...ship, livery: '12.10.3.0.12' })).toEqual({ ...ship, livery: '12.10.3.0.12' });
    expect(trip(m.player('u'), { ...ana, outfit: 6 })).toEqual({ ...ana, outfit: 6 });
    for (const livery of [[1, 2], '1.2.3', '1.2.3.4.5.6', '123.0.0.0.0', 'azul', 7]) expect(m.ship(0).read({ ...(m.ship(0).write(ship) as object), livery }), String(livery)).toEqual(ship);
    for (const outfit of [7, -1, 1.5, 'capa', 0]) expect(m.player('u').read({ ...(m.player('u').write(ana) as object), outfit }), String(outfit)).toEqual(ana);
  });

  it('o contrato do navio', () => {
    const contract = { id: 'abcdefghijkl', from: 'porto-do-meio', to: 'porto-palmeira', value: 142, dueAt: NOW + 900, crates: [1, 2] };
    expect(trip(m.contract(1), contract)).toEqual(contract);
    const map = { id: 'ABCdef123456', from: 'porto-do-meio', chest: 'chestIron', island: 'papagaio-rei', dig: 3 } as const;
    expect(trip(m.treasure(1), map)).toEqual(map);
    expect(m.treasure(1).read({ ...(m.treasure(1).write(map) as object), b: 'crate' })).toBeNull();
    expect(messageBytes(m.treasure(1).path, m.treasure(1).write(map))).toBeLessThanOrEqual(200);
    expect(trip(m.quests(1), { contract, map })).toEqual({ contract, map });
    expect(m.quests(1).read({ contract: m.contract(1).write(contract) })).toEqual({ contract, map: null });
    expect(m.quests(1).read(null)).toEqual({ contract: null, map: null });
    expect(m.contract(1).path).toBe(`${m.quests(1).path}/contract`);
    expect(m.contract(1).read({ ...(m.contract(1).write(contract) as object), i: 'x' })).toBeNull();
    expect(messageBytes(m.contract(1).path, m.contract(1).write(contract))).toBeLessThanOrEqual(300);
  });

  it('os nós das specs têm o nome combinado', () => {
    expect([m.damage(0).path, m.cargo('a').path, m.quests(1).path]).toEqual(['m/aB3dE9/d/0', 'm/aB3dE9/g/a', 'm/aB3dE9/k/1']);
    expect(m.claim('papagaio-rei.gruta.1').path).toBe('m/aB3dE9/x/papagaio-rei_gruta_1');
    const finds = ISLANDS.flatMap((island) => (island.finds ?? []).map((find) => `${island.id}.${find.id}`));
    expect(new Set(finds.map(keyOf)).size).toBe(finds.length);
  });

  it('a identidade de um achado diz de onde ele veio, e cabe no que as regras aceitam', () => {
    const spots = [...ISLANDS.flatMap((island) => (island.finds ?? []).map((find) => `${island.id}.${find.id}`)), 'mar.12'];
    for (const spot of spots) {
      const id = findId('aB3dE9', spot, 10_764);
      expect(id).toMatch(/^[A-Za-z0-9_:-]{1,80}$/);
      expect(findFrom(id)).toEqual({ map: 'aB3dE9', spot, cycle: 10_764 });
      expect(keyOf(spot)).toMatch(/^[A-Za-z0-9_-]{1,60}$/);
    }
    for (const id of ['abcdefghijkl:1', 'abcdefghijkl:bau', 'arca', 'aB3dE9:mar_1:01', 'aB3dE9:mar_1:1.5', 'aB3dE9:mar.1:1', 'aB3dE9:mar:1']) expect(findFrom(id), id).toBeNull();
  });

  it('quem ficou com um achado', () => {
    const claim = { cycle: 10_764, uid: 'x'.repeat(28), at: serverMs(NOW) };
    expect(trip(m.claim('mar.3'), claim)).toEqual(claim);
    expect([...m.claims.read({ mar_3: m.claim('mar.3').write(claim), mar_4: 'x' })]).toEqual([['mar_3', claim]]);
    expect(messageBytes(m.claim('papagaio-rei.gruta.1').path, m.claim('mar.3').write(claim))).toBeLessThanOrEqual(190);
  });

  it('o dano guarda todos os furos e mastros de qualquer navio, e a carga, todos os lugares', () => {
    for (const config of SHIPS) {
      const { layout } = shipModel(config);
      const damage = { ...intact({ masts: config.masts.length }, NOW), holes: layout.holeSlots.map((_, slot) => ({ slot, source: 'bomb' as const, mend: atRest(0) })) };
      expect(trip(m.damage(0), { damage, tally: {} })!.damage, config.id).toEqual(damage);
      const spot = layout.cargoSpots.length - 1;
      expect(trip(m.cargo('x'), volume({ in: 'ship', ship: 'ship-1', spot }))!.at).toMatchObject({ spot });
    }
  });

  it('um volume estranho não esconde os outros, e cada um leva a própria chave', () => {
    const { read } = m.cargoes;
    const good = m.cargo('a').write(volume({ in: 'hands', player: '3' }));
    expect(read(null)).toEqual([]);
    expect(read({ a: good, b: 7, c: { k: 'chest' }, d: { k: 'chest', h: 1, s: [0, 1] }, 'aB3dE9:p1:2': good }).map(({ id }) => id)).toEqual(['a', 'aB3dE9:p1:2']);
  });

  it('o estado de um navio de antes desta versão, sem os nós novos, é o de um navio inteiro', () => {
    expect([m.damage(0).read(null), m.cargoes.read(null), m.hands(0).read({ n: 3 })?.buckets]).toEqual([null, [], 3]);
    expect(m.voyage(0).read(m.voyage(0).write(voyage))).not.toHaveProperty('touches');
  });

  it('cada nó tem o próprio caminho', () => {
    const paths = SAMPLES.map(([, { path }]) => path);
    expect(new Set(paths).size).toBe(paths.length);
    const posts = [m.post(0, 'helm'), m.post(0, 'table'), m.post(0, 'gun0'), m.post(0, 'gun11'), m.post(1, 'helm')].map(({ path }) => path);
    expect(new Set(posts).size).toBe(posts.length);
  });

  it('os tiros giram num anel, com identidade própria', () => {
    expect(m.shot(3, SHOT_RING + 2).path).toBe(m.shot(3, 2).path);
    expect(shotId(3, 18)).not.toBe(shotId(3, 2));
  });

  it('quem volta recupera a vida e a morte, sem o autor', () => {
    const t = NOW + 5;
    const hurtOnce = hurt(createVitals(), 30, 'splinters', NOW, '1-1');
    expect(healthAt(restoreVitals(trip(m.vitals(0), reportVitals(hurtOnce, null))!), t)).toBe(70);
    expect(restoreVitals(reportVitals(hurt(hurtOnce, 100, 'ball', NOW), 4)).death).toEqual({ t: NOW, cause: 'ball' });
  });

  it('carregar, mirar e acender um canhão cabem nos dois nós dele', () => {
    const cannon = lightFuse(load(aim(IDLE_CANNON, 0.3, 1, -1, NOW), { kind: 'bomb', litAt: NOW }, NOW)!, NOW + 2)!;
    expect({ ...trip(m.aim(0, 1), cannon), ...trip(m.charge(0, 1), cannon) }).toEqual(cannon);
  });

  it('puxar a adriça passa pela rede', () => {
    for (const config of SHIPS) {
      const { sails } = haulSail(createControls(config, 1), config.handling, 0, 1, 2, NOW);
      expect(trip(m.sail(0, 0), sails[0])!.rate).toBeCloseTo(sails[0].rate, 6);
    }
  });

  it('a concessão vence em 12 s pela hora do servidor', () => {
    const lease = { seat: 2, at: SERVER };
    expect(isHeld(lease, SERVER + LEASE_TIME - 1)).toBe(true);
    expect(isHeld(lease, SERVER + LEASE_TIME)).toBe(false);
    expect(isHeld(null, SERVER)).toBe(false);
  });

  it('descarta instante no futuro ou velho demais', () => {
    expect(isTimely(NOW + 0.9, NOW)).toBe(true);
    expect(isTimely(NOW + 1.1, NOW)).toBe(false);
    expect(isTimely(NOW - 11, NOW, 12)).toBe(true);
    expect(isTimely(NOW - 13, NOW, 12)).toBe(false);
    expect(seaTime(serverMs(NOW))).toBeCloseTo(NOW, 3);
  });

  it('cada mensagem cabe na conta de tráfego da spec', () => {
    const bytes = <T>(ref: NodeRef<T>, value: T): number => messageBytes(ref.path, ref.write(value));
    const ball: ShotReport = { ...shot, item: { kind: 'ball', litAt: null }, explodesAt: null, by: null };
    const health = { value: 61.23456, rate: -10, since: NOW };
    expect(bytes(m.position(11, () => NOW), { t: NOW, ship: 0, posture: 'walk', x: 1, y: 2, z: 3, yaw: 0, pitch: 0, vx: 1, vy: 0, vz: 0 })).toBe(106);
    expect(bytes(m.voyage(3), voyage)).toBeLessThanOrEqual(244);
    expect(bytes(m.voyage(3), { ...voyage, aground: { ...aground, tide: 630_720_002 }, seat: seating })).toBeLessThanOrEqual(371);
    expect(bytes(m.sail(3, 2), { value: 0.123456, rate: -0.111111, since: NOW })).toBeLessThanOrEqual(130);
    expect(bytes(m.yard(3, 2), { value: -0.123456, rate: -0.111111, since: NOW, ideal: -0.654321 })).toBeLessThanOrEqual(130);
    expect(bytes(m.shot(11, 15), ball)).toBeLessThanOrEqual(180);
    expect(bytes(m.shot(11, 15), shot)).toBeLessThanOrEqual(205);
    expect(bytes(m.hands(11), { work: { post: 'capstan', index: 11, dir: -1 }, dropAnchor: false, buckets: 0 })).toBeLessThanOrEqual(112);
    expect(bytes(m.vitals(11), reportVitals({ ...createVitals(), health, breath: { value: 0, rate: -1, since: NOW }, under: true }, null))).toBeLessThanOrEqual(151);
  });
});
