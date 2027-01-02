import { fuseEnd, type AimAxis, type Cannon } from '../combat/cannon';
import { MAX_AIRBORNE } from '../combat/projectiles';
import type { Shot } from '../combat/flight';
import type { Cargo } from '../cargo/cargo';
import type { Aground } from '../controls/aground';
import type { Touch } from '../controls/alongside';
import { MAX_MARKERS, ZOOMS, type ChartView, type Marker } from '../controls/chart';
import type { Seat } from '../controls/seat';
import type { Yard } from '../controls/ship-controls';
import type { Voyage } from '../controls/voyage';
import { atRest, type Work } from '../controls/work';
import { MEMORY, type BlowSource, type Hole, type MastDamage, type ShipDamage } from '../damage/damage';
import type { Chest } from '../economy/treasure';
import type { Stove } from '../items/galley';
import { AMMO, ARM_KINDS, DIG_KINDS, isAmmo, isMeat, MEATS, STOCK_KINDS, type Ammo, type Arm, type Bucket, type DigTool, type Item, type Meat, type Plank, type StockKind } from '../items/items';
import type { DamageCause } from '../player/damage';
import { WORLD, type FrameId } from '../player/frames';
import { createVitals, FULL_BREATH, FULL_HEALTH, type Vitals } from '../player/vitals';
import { SEA_EPOCH } from '../sea/clock';
import type { ShipCourse } from '../sea/ship-motion';
import { as, bool, dictionary, fields, int, list, nullable, num, oneOf, text, tuple, type Codec, type Json } from './codec';
import { CODE_PATTERN, CREW_SIZE, MAX_MAPS, MAX_PLAYERS, MAX_SHIPS, NICKNAME_PATTERN, SHIP_SLOTS, type ShipId } from './names';
import { POSITION_LENGTH, readPosition, writePosition, type Sample, type ShipSlot } from './position';

/**
 * Tudo o que passa pelo RTDB: caminhos, formatos e limites. Usado pelo jogo, pela API e pelos testes das regras. Nó
 * novo exige entrada aqui, regra, teste de recusa e linha na conta de tráfego.
 *
 * O que se lê é o que se escreveu arredondado, e escrever de novo não o muda: quem publica usa o valor lido de volta
 * (`settled`), para fazer a mesma conta que os outros.
 */

export * from './names';

/** Sobe a cada mudança que uma versão antiga não entende: mapas de versões diferentes não se misturam. */
export const SCHEMA_VERSION = 3;

const SHIP_IDS = Object.keys(CREW_SIZE) as ShipId[];
/** A maior tripulação. */
const MAX_CREW = Math.max(...Object.values(CREW_SIZE));

/** Prazos, em milissegundos. */
export const LEASE_TIME = 12_000;
export const LEASE_RENEWAL = 5_000;

/** O que as regras conferem na rota, em m/s, e até onde se vai do centro do mapa, em metros. */
export const MAX_COURSE_SPEED = 8;
/** O vento leva a 0,25; encostado noutro casco, a velocidade de lado também é deriva. */
export const MAX_DRIFT_SPEED = 8;
/** O que se anda ao todo entre duas rotas. */
export const MAX_TRAVEL_SPEED = 9.5;
export const WORLD_LIMIT = 10_000;
/** Maiores índices dos postos de qualquer navio. */
const MAX_INDEX = 63;
const MAX_CANNON = 11;
/** Mais do que o dobro do básico do Galeão, em cada item e em carnes que já foram ao forno. */
const MAX_STOCK = 96;
const MAX_COOKED = 40;

// Nomes.
export const MAP_ID_PATTERN = /^[A-Za-z0-9]{6}$/;
export const CREW_ID_PATTERN = /^[A-Za-z0-9]{12}$/;
export const UID_PATTERN = /^[A-Za-z0-9:_-]{1,128}$/;
const HARBOR_PATTERN = /^[a-z0-9-]{1,40}$/;
/** Uma missão da Feitoria. */
export const MISSION_PATTERN = /^[A-Za-z0-9]{12}$/;

// Peças comuns.
/** Instante no relógio do mar, em segundos, com milissegundos. */
const time = num(0, 4e9, 3);
/** Hora do servidor, em milissegundos. */
const serverTime = num(SEA_EPOCH, SEA_EPOCH + 4e12, 0);
/** Uma hora do servidor lida do banco, ou `null`. */
export const serverTimeOf = (raw: unknown): number | null => serverTime.read(raw) ?? null;
const seat = int(0, MAX_PLAYERS - 1);
const slot = oneOf(SHIP_SLOTS);
const plane = num(-WORLD_LIMIT, WORLD_LIMIT, 3);
const angle = num(-1e4, 1e4, 6);
const share = num(0, 1, 6);

const work = (min: number, max: number): Codec<Work> => as(tuple(num(min, max, 6), num(-100, 100, 6), time), ([value, rate, since]) => ({ value, rate, since }), ({ value, rate, since }) => [value, rate, since] as const);

const yard: Codec<Yard> = as(
  tuple(num(-1, 1, 6), num(-100, 100, 6), time, num(-1, 1, 6)),
  ([value, rate, since, ideal]) => ({ value, rate, since, ideal }),
  ({ value, rate, since, ideal }) => [value, rate, since, ideal] as const,
);

const meat: Codec<Meat> = as(tuple(oneOf(MEATS), num(0, 1e6, 3)), ([kind, cooked]) => ({ kind, cooked }), ({ kind, cooked }) => [kind, cooked] as const);
const ammo: Codec<Ammo> = as(tuple(oneOf(AMMO), nullable(time)), ([kind, litAt]) => ({ kind, litAt }), ({ kind, litAt }) => [kind, litAt] as const);
const plank: Codec<Plank> = as(tuple(oneOf(['plank'] as const)), ([kind]) => ({ kind }), ({ kind }) => [kind] as const);
/** Vazio, só o nome. */
const bucket: Codec<Bucket> = as(tuple(oneOf(['bucket'] as const), nullable(share)), ([kind, water]) => ({ kind, water: water ?? 0 }), ({ kind, water }) => [kind, water || null] as const);
/** O que se leva e não tem estado: pá, mapa e armas. */
const tool: Codec<DigTool | Arm> = as(tuple(oneOf([...DIG_KINDS, ...ARM_KINDS])), ([kind]) => ({ kind }), ({ kind }) => [kind] as const);
const item: Codec<Item> = {
  write: (value) => (isMeat(value) ? meat.write(value) : isAmmo(value) ? ammo.write(value) : value.kind === 'plank' ? plank.write(value) : value.kind === 'bucket' ? bucket.write(value) : tool.write(value)),
  read: (raw) => meat.read(raw) ?? ammo.read(raw) ?? plank.read(raw) ?? bucket.read(raw) ?? tool.read(raw),
};

/** O que só enfeita: estranho, vale como ausente, e não esconde o resto do nó. */
const extra = <T>(codec: Codec<T>): Codec<T | null> => ({ write: (value) => (value === null ? null : codec.write(value)), read: (raw) => codec.read(raw) ?? null });

// O que cada jogador diz de si.

/** O que as mãos operam. De `hole` a `helmMend`, consertos. `dig` é cavar em terra: o lugar na ilha, ou `NOWHERE`. */
export const HAND_POSTS = ['sail', 'brace', 'capstan', 'helm', 'hole', 'stump', 'yard', 'helmMend', 'dig'] as const;
export interface Hand {
  readonly post: (typeof HAND_POSTS)[number];
  readonly index: number;
  readonly dir: 1 | -1;
}
/** As mãos de um jogador. */
export interface Hands {
  readonly work: Hand | null;
  /** Mandou soltar a âncora: fica até ela descer, para a ordem não se perder na troca de responsável. */
  readonly dropAnchor: boolean;
  /** Saldo dos baldes que já tirou do porão, menos os que devolveu: o responsável desconta a diferença. */
  readonly buckets: number | null;
}
export const IDLE_HANDS: Hands = { work: null, dropAnchor: false, buckets: null };
/** Baldes, em milésimos: as duas pontas da conta se comparam sem sobra. */
const buckets = num(-1e6, 1e6, 3);
const hand: Codec<Hand> = as(tuple(oneOf(HAND_POSTS), int(0, MAX_INDEX), oneOf([1, -1])), ([post, index, dir]) => ({ post, index, dir }), ({ post, index, dir }) => [post, index, dir] as const);
const hands: Codec<Hands> = as(
  fields({ w: nullable(hand), a: nullable(bool), n: nullable(buckets) }),
  ({ w, a, n }) => ({ work: w, dropAnchor: a ?? false, buckets: n }),
  ({ work, dropAnchor, buckets }) => ({ w: work, a: dropAnchor || null, n: buckets }),
);

export const CAUSES = ['fall', 'drown', 'lava', 'ball', 'splinters', 'bomb', 'bullet', 'blade'] as const satisfies readonly DamageCause[];
/** A vida de um jogador, como os outros a veem. */
export interface VitalsReport extends Pick<Vitals, 'health' | 'breath' | 'under' | 'burning'> {
  /** `by`: lugar de quem o derrubou, ou `null`. */
  readonly death: { readonly t: number; readonly cause: DamageCause; readonly by: number | null } | null;
}
export const reportVitals = ({ health, breath, under, burning, death }: Vitals, by: number | null): VitalsReport => ({ health, breath, under, burning, death: death && { ...death, by } });
/** A vida de quem volta depois de cair da rede. O que só ele sabia recomeça. */
export const restoreVitals = ({ death, ...rest }: VitalsReport): Vitals => ({ ...createVitals(), ...rest, death: death && { t: death.t, cause: death.cause } });
const vitals: Codec<VitalsReport> = as(
  fields({ h: work(0, FULL_HEALTH), b: work(0, FULL_BREATH), u: nullable(bool), l: nullable(bool), d: nullable(tuple(time, oneOf(CAUSES), nullable(seat))) }),
  ({ h, b, u, l, d }) => ({ health: h, breath: b, under: u ?? false, burning: l ?? false, death: d && { t: d[0], cause: d[1], by: d[2] } }),
  ({ health, breath, under, burning, death }) => ({ h: health, b: breath, u: under || null, l: burning || null, d: death && ([death.t, death.cause, death.by] as const) }),
);

/** Um tiro, de canhão ou de arma de mão, um golpe de espada ou um arremesso, como todos o recebem. A identidade é `jogador-sequência`. */
export interface ShotReport extends Omit<Shot, 'id' | 'ammo'> {
  /** Sequência de quem o publica: dela sai o lugar no anel. */
  readonly seq: number;
  readonly item: Item;
  /** Navio de onde saiu, ou `null` do mundo. */
  readonly from: ShipSlot | null;
  readonly thrown: boolean;
  /** Lugar de quem atirou, se não é quem publica: o tiro de canhão sai pelo responsável do navio. */
  readonly by: number | null;
}
export const SHOT_RING = MAX_AIRBORNE;
export const shotId = (seat: number, seq: number): string => `${seat}-${seq}`;
/** Em centímetros e cm/s: quem atira voa com o valor lido de volta, e o voo é o mesmo em todos. */
const spot = num(-WORLD_LIMIT, WORLD_LIMIT, 2);
const velocity = num(-200, 200, 2);
const shot: Codec<ShotReport> = as(
  fields({ q: int(0, 1e9), f: tuple(time, spot, spot, spot, velocity, velocity, velocity), i: item, e: nullable(time), n: nullable(slot), h: nullable(bool), b: nullable(seat) }),
  // O fim do pavio só vai se não for o do item.
  ({ q, f: [t, x, y, z, vx, vy, vz], i, e, n, h, b }) => ({ seq: q, t, position: { x, y, z }, velocity: { x: vx, y: vy, z: vz }, item: i, explodesAt: e ?? fuseEnd(i), from: n, thrown: h ?? false, by: b }),
  ({ seq, t, position: p, velocity: v, item: i, explodesAt, from, thrown, by }) => ({ q: seq, f: [t, p.x, p.y, p.z, v.x, v.y, v.z] as const, i, e: explodesAt === fuseEnd(i) ? null : explodesAt, n: from, h: thrown || null, b: by }),
);

/** Onde o jogador está, para quem decide o que escutar: num navio ou num quadrante. */
export type Whereabouts = ShipSlot | string;
const quadrant = text(/^[A-T](?:[1-9]|1\d|20)$/);
const whereabouts: Codec<Whereabouts> = {
  write: (value) => value,
  read: (raw) => slot.read(raw) ?? quadrant.read(raw),
};

// O navio, escrito pelo responsável.

/** Quem é o responsável e quando renovou a concessão, na hora do servidor. */
export interface Lease {
  readonly seat: number;
  readonly at: number;
}
const lease: Codec<Lease> = as(fields({ j: seat, t: serverTime }), ({ j, t }) => ({ seat: j, at: t }), (it) => ({ j: it.seat, t: it.at }));
/** Se a concessão ainda vale. `now` é a hora do servidor, em milissegundos. */
export const isHeld = (it: Lease | null, now: number): it is Lease => it !== null && now < it.at + LEASE_TIME;

const speed = num(0, MAX_COURSE_SPEED, 6);
const drift = num(-MAX_DRIFT_SPEED, MAX_DRIFT_SPEED, 6);
const turn = num(-10, 10, 8);
/** Os doze números da rota, sempre todos: as regras os leem pela posição. */
const course: Codec<ShipCourse> = as(
  tuple(plane, plane, angle, time, speed, speed, time, turn, turn, time, drift, drift),
  ([x, z, heading, startedAt, fromSpeed, speed, speedAt, fromTurn, turn, turnAt, driftX, driftZ]) => ({ x, z, heading, startedAt, fromSpeed, speed, speedAt, fromTurn, turn, turnAt, driftX, driftZ }),
  ({ x, z, heading, startedAt, fromSpeed, speed, speedAt = startedAt, fromTurn = 0, turn = 0, turnAt = startedAt, driftX = 0, driftZ = 0 }) =>
    [x, z, heading, startedAt, fromSpeed, speed, speedAt, fromTurn, turn, turnAt, driftX, driftZ] as const,
);
const tick = int(0, 8e10);
const aground: Codec<Aground> = as(
  fields({ t: time, s: angle, e: work(0, 1e3), m: nullable(tick) }),
  ({ t, s, e, m }) => ({ at: t, seaward: s, effort: e, tide: m }),
  ({ at, seaward, effort, tide }) => ({ t: at, s: seaward, e: effort, m: tide }),
);
const rest = tuple(share, num(-1, 1, 6));
const settling: Codec<Seat> = as(
  tuple(time, rest, rest),
  ([at, from, to]) => ({ at, from: { held: from[0], lean: from[1] }, to: { held: to[0], lean: to[1] } }),
  ({ at, from, to }) => [at, [from.held, from.lean], [to.held, to.lean]] as const,
);
const point = num(-200, 200, 3);
const shock = tuple(time, point, point, point, num(-1, 1, 6), num(-1, 1, 6), num(0, 50, 3));
/** O contato com outro navio: o que o responsável por ele, ou quem assumir este, não tira da rota. */
const touch: Codec<Omit<Touch, 'other'>> = as(
  tuple(tick, oneOf([0, 1, 2]), nullable(shock)),
  ([tick, state, hit]) => ({
    tick, near: state === 1, off: state === 2, push: null, over: null, guess: null,
    shock: hit && { t: hit[0], point: { x: hit[1], y: hit[2], z: hit[3] }, normal: { x: hit[4], y: 0, z: hit[5] }, speed: hit[6] },
  }),
  ({ tick, near, off, shock: hit }) => [tick, off ? 2 : near ? 1 : 0, hit && ([hit.t, hit.point.x, hit.point.y, hit.point.z, hit.normal.x, hit.normal.z, hit.speed] as const)] as const,
);
/** Rota, encalhe, último passo e os contatos, por vaga do outro navio. */
const voyage: Codec<Voyage> = as(
  fields({ c: course, p: tick, a: nullable(aground), s: nullable(settling), k: dictionary(/^\d{1,2}$/, touch, 8) }),
  ({ c, p, a, s, k }) => ({ course: c, tick: p, aground: a, ...(s && { seat: s }), ...(Object.keys(k).length > 0 && { touches: Object.entries(k).map(([other, it]) => ({ other, ...it })) }) }),
  ({ course, tick, aground, seat, touches = [] }) => ({ c: course, p: tick, a: aground, s: seat ?? null, k: Object.fromEntries(touches.map(({ other, ...it }) => [other, it])) }),
);

/** O que cada lugar já entregou ao navio: baldes descontados do saldo dele e tábuas pregadas. Passa de uma vida do navio à outra. */
export interface Tally {
  readonly buckets: number;
  readonly planks: number;
}
export interface DamageReport {
  readonly damage: ShipDamage;
  readonly tally: Readonly<Record<string, Tally>>;
}
export const BLOW_SOURCES = ['ball', 'bomb', 'ground', 'ram', 'storm', 'black'] as const satisfies readonly BlowSource[];
const MAX_HOLES = 20;
const source: Codec<BlowSource> = as(int(0, BLOW_SOURCES.length - 1), (i) => BLOW_SOURCES[i], (it) => BLOW_SOURCES.indexOf(it));
/** Um conserto que ninguém começou não se escreve. */
const mend: Codec<Work> = as(nullable(work(0, 1)), (it) => it ?? atRest(0), (it) => (it.value === 0 && it.rate === 0 ? null : it));
const hole: Codec<Hole> = as(tuple(int(0, MAX_HOLES - 1), source, mend), ([slot, source, mend]) => ({ slot, source, mend }), ({ slot, source, mend }) => [slot, source, mend] as const);
const brokenMast: Codec<MastDamage> = as(
  fields({ h: nullable(int(0, 9)), f: nullable(tuple(time, oneOf([1, -1]))), p: nullable(int(0, 9)), r: nullable(time), y: nullable(bool), w: mend }),
  ({ h, f, p, r, y, w }) => ({ hits: h ?? 0, fell: f && { at: f[0], side: f[1] }, planks: p ?? 0, raisedAt: r, yard: y ?? false, mend: w }),
  ({ hits, fell, planks, raisedAt, yard, mend }) => ({ h: hits || null, f: fell && ([fell.at, fell.side] as const), p: planks || null, r: raisedAt, y: yard || null, w: mend }),
);
/** Um mastro inteiro é só um 0: a lista guarda quantos há. */
const mast: Codec<MastDamage> = {
  write: (value) => {
    const raw = brokenMast.write(value);
    return Object.keys(raw as object).length === 0 ? 0 : raw;
  },
  read: (raw) => brokenMast.read(raw === 0 ? null : raw),
};
/** As identidades dos golpes. */
const BLOW_PATTERN = /^[\w:-]{1,40}$/;
const damage: Codec<DamageReport> = as(
  fields({
    v: nullable(int(0, 1e6)), h: list(hole, MAX_HOLES), p: list(int(0, MAX_HOLES - 1), MAX_HOLES), w: tuple(num(0, 200, 3), time), m: list(mast, 3),
    t: nullable(work(0, 1)), u: nullable(time), e: list(text(BLOW_PATTERN), MEMORY), k: dictionary(/^\d{1,2}$/, tuple(buckets, int(0, 1e6)), MAX_PLAYERS),
  }),
  ({ v, h, p, w, m, t, u, e, k }) => ({
    damage: { life: v ?? 0, holes: h, patched: p, water: { amount: w[0], since: w[1] }, masts: m, helm: { broken: t !== null, mend: t ?? atRest(0) }, truceUntil: u, recent: e },
    tally: Object.fromEntries(Object.entries(k).map(([seat, [buckets, planks]]) => [seat, { buckets, planks }])),
  }),
  ({ damage: { life, holes, patched, water, masts, helm, truceUntil, recent }, tally }) => ({
    v: life || null, h: holes, p: patched, w: [water.amount, water.since] as const, m: masts, t: helm.broken ? helm.mend : null, u: truceUntil, e: recent,
    k: Object.fromEntries(Object.entries(tally).map(([seat, { buckets, planks }]) => [seat, [buckets, planks] as const])),
  }),
);

/** O navio de uma vaga, como espaço: o mesmo nome em todo cliente. */
export const shipFrameId = (slot: ShipSlot): FrameId => `ship-${slot}`;
const slotOf = (id: FrameId): ShipSlot => Number(id.slice(5)) as ShipSlot;
/** Em terra, -1: o banco tira o nulo do meio de uma lista. */
const space: Codec<FrameId> = as(oneOf([-1, ...SHIP_SLOTS]), (it) => (it < 0 ? WORLD.id : shipFrameId(it as ShipSlot)), (id) => (id === WORLD.id ? -1 : slotOf(id)));
/** Um volume: nas mãos de um lugar, guardado num navio, no chão ou na água. Um, e só um, dos quatro. */
const cargo: Codec<Omit<Cargo, 'id'>> = as(
    fields({ k: text(/^[\w-]{1,24}$/), h: nullable(seat), s: nullable(tuple(slot, int(0, 15))), g: nullable(tuple(space, plane, num(-200, 400, 3), plane, time)), w: nullable(tuple(plane, plane, num(0, 200, 3), time)) }),
    ({ k, h, s, g, w }): Omit<Cargo, 'id'> => ({
      kind: k,
      at: h !== null ? { in: 'hands', player: String(h) }
        : s ? { in: 'ship', ship: shipFrameId(s[0]), spot: s[1] }
        : g ? { in: 'ground', frame: g[0], x: g[1], y: g[2], z: g[3], since: g[4] }
        : { in: 'water', x: w?.[0] ?? 0, z: w?.[1] ?? 0, depth: w?.[2] ?? 0, since: w?.[3] ?? 0 },
    }),
    ({ kind, at }) => ({
      k: kind,
      h: at.in === 'hands' ? Number(at.player) : null,
      s: at.in === 'ship' ? ([slotOf(at.ship), at.spot] as const) : null,
      g: at.in === 'ground' ? ([at.frame, at.x, at.y, at.z, at.since] as const) : null,
      w: at.in === 'water' ? ([at.x, at.z, at.depth, at.since] as const) : null,
    }),
);

// O navio, mudado pela tripulação.

/** Postos que só um assume: o timão, a mesa e cada canhão. */
export type Post = 'helm' | 'table' | `gun${number}`;
export type CannonCharge = Pick<Cannon, 'load' | 'fuseAt' | 'firedAt'>;
export type CannonAim = Pick<Cannon, 'yaw' | 'pitch'>;
const charge: Codec<CannonCharge> = as(
  fields({ l: nullable(tuple(ammo, time)), f: nullable(time), t: nullable(time) }),
  ({ l, f, t }) => ({ load: l && { ammo: l[0], since: l[1] }, fuseAt: f, firedAt: t }),
  ({ load, fuseAt, firedAt }) => ({ l: load && ([load.ammo, load.since] as const), f: fuseAt, t: firedAt }),
);
const axis: Codec<AimAxis> = as(tuple(num(-2, 2, 6), oneOf([-1, 0, 1]), time), ([value, dir, since]) => ({ value, dir, since }), ({ value, dir, since }) => [value, dir, since] as const);
const aim: Codec<CannonAim> = as(tuple(axis, axis), ([yaw, pitch]) => ({ yaw, pitch }), ({ yaw, pitch }) => [yaw, pitch] as const);
const stove: Codec<Stove> = as(fields({ m: nullable(meat), t: nullable(time) }), ({ m, t }) => ({ meat: m, since: t ?? 0 }), ({ meat, since }) => ({ m: meat, t: meat && since }));
const chartPoint = num(-WORLD_LIMIT, WORLD_LIMIT, 0);
const marker: Codec<Marker> = as(tuple(chartPoint, chartPoint), ([x, z]) => ({ x, z }), ({ x, z }) => [x, z] as const);
const view: Codec<ChartView> = as(tuple(num(-WORLD_LIMIT, WORLD_LIMIT, 1), num(-WORLD_LIMIT, WORLD_LIMIT, 1), oneOf(ZOOMS)), ([x, z, zoom]) => ({ x, z, zoom }), ({ x, z, zoom }) => [x, z, zoom] as const);

// O que só a API escreve.

/** Um navio numa vaga: a reserva guarda a lotação inteira. */
export interface Berth {
  readonly crew: string;
  readonly ship: ShipId;
  /** Lugares de jogador, de 0 a 11, que são dele. */
  readonly seats: readonly number[];
  /** O posto em que nasce: dois que zarpam ao mesmo tempo não escolhem o mesmo. */
  readonly harbor: string;
  readonly reservedAt: number;
}
export interface MapSlots {
  readonly version: number;
  readonly createdAt: number;
  readonly ships: Readonly<Record<string, Berth>>;
}
const berth: Codec<Berth> = as(
  fields({ t: text(CREW_ID_PATTERN), k: oneOf(SHIP_IDS), j: list(seat, MAX_CREW), p: text(HARBOR_PATTERN), at: serverTime }),
  ({ t, k, j, p, at }) => ({ crew: t, ship: k, seats: j, harbor: p, reservedAt: at }),
  ({ crew, ship, seats, harbor, reservedAt }) => ({ t: crew, k: ship, j: seats, p: harbor, at: reservedAt }),
);
const version = int(1, 1e6);
const mapSlots: Codec<MapSlots> = as(
  fields({ v: version, at: serverTime, n: dictionary(/^[0-3]$/, berth, MAX_SHIPS) }),
  ({ v, at, n }) => ({ version: v, createdAt: at, ships: n }),
  (it) => ({ v: it.version, at: it.createdAt, n: it.ships }),
);

export interface CrewMember {
  readonly nickname: string;
  /** Lugar no cais, de 0 a 3, em que registra a presença. */
  readonly place: number;
  readonly joinedAt: number;
}
/** Uma tripulação no cais ou no mar. */
export interface Crew {
  readonly code: string;
  readonly ship: ShipId;
  readonly captain: string;
  readonly createdAt: number;
  readonly members: Readonly<Record<string, CrewMember>>;
  /** Onde ela navega, ou `null` no cais. */
  readonly sailing: { readonly map: string; readonly slot: ShipSlot } | null;
}
const nickname = text(NICKNAME_PATTERN);
const uid = text(UID_PATTERN);
const member: Codec<CrewMember> = as(
  fields({ k: nickname, j: int(0, MAX_CREW - 1), at: serverTime }),
  ({ k, j, at }) => ({ nickname: k, place: j, joinedAt: at }),
  (it) => ({ k: it.nickname, j: it.place, at: it.joinedAt }),
);
const crew: Codec<Crew> = as(
  fields({ c: text(CODE_PATTERN), s: oneOf(SHIP_IDS), k: uid, at: serverTime, u: dictionary(UID_PATTERN, member, MAX_CREW), m: nullable(tuple(text(MAP_ID_PATTERN), slot)) }),
  ({ c, s, k, at, u, m }) => ({ code: c, ship: s, captain: k, createdAt: at, members: u, sailing: m && { map: m[0], slot: m[1] } }),
  (it) => ({ c: it.code, s: it.ship, k: it.captain, at: it.createdAt, u: it.members, m: it.sailing && ([it.sailing.map, it.sailing.slot] as const) }),
);

export interface MapInfo {
  readonly version: number;
  readonly seed: number;
  readonly createdAt: number;
}
/** `seed` por extenso: a 019 o lê por este nome. */
const mapInfo: Codec<MapInfo> = as(fields({ v: version, seed: int(0, 2 ** 32 - 1), at: serverTime }), ({ v, seed, at }) => ({ version: v, seed, createdAt: at }), (it) => ({ v: it.version, seed: it.seed, at: it.createdAt }));

/** Um jogador do mapa. */
export interface Player {
  readonly ship: ShipSlot;
  readonly seat: number;
  readonly nickname: string;
  readonly joinedAt: number;
  /** Roupa comprada, de 1 a 6. Sem ela, a de graça. */
  readonly outfit?: number;
}
const player: Codec<Player> = as(
  fields({ n: slot, j: seat, k: nickname, at: serverTime, outfit: extra(int(1, 6)) }),
  ({ n, j, k, at, outfit }) => ({ ship: n, seat: j, nickname: k, joinedAt: at, ...(outfit && { outfit }) }),
  (it) => ({ n: it.ship, j: it.seat, k: it.nickname, at: it.joinedAt, outfit: it.outfit ?? null }),
);
/** Um navio do mapa e o posto onde nasceu. */
export interface ShipInfo {
  readonly ship: ShipId;
  readonly crew: string;
  readonly harbor: string;
  /** Como `economy/livery.ts` a escreve. Sem ela, a de graça. */
  readonly livery?: string;
}
const shipInfo: Codec<ShipInfo> = as(
  fields({ k: oneOf(SHIP_IDS), t: text(CREW_ID_PATTERN), p: text(HARBOR_PATTERN), livery: extra(text(/^\d{1,2}(\.\d{1,2}){4}$/)) }),
  ({ k, t, p, livery }) => ({ ship: k, crew: t, harbor: p, ...(livery && { livery }) }),
  ({ ship, crew, harbor, livery }) => ({ k: ship, t: crew, p: harbor, livery: livery ?? null }),
);

/** O contrato que uma tripulação aceitou. */
export interface ActiveContract {
  readonly id: string;
  /** Ids dos postos. */
  readonly from: string;
  readonly to: string;
  /** O que paga cada caixote no prazo. */
  readonly value: number;
  /** Fim do prazo, no relógio do mar. */
  readonly dueAt: number;
  /** Números dos caixotes que ainda não foram vendidos. */
  readonly crates: readonly number[];
}
/** O mapa do tesouro que uma tripulação pegou. Acaba com o baú desenterrado, também antes de a API o apagar. */
export interface ActiveTreasure {
  readonly id: string;
  /** Id do posto que o deu: dele e da identidade saem o lugar e a pista (`economy/treasure.ts`). */
  readonly from: string;
  readonly chest: Chest;
  /** Id da ilha, e a posição em `digSpotsOf`. */
  readonly island: string;
  readonly dig: number;
}
/** As missões de um navio. */
export interface Quests {
  readonly contract: ActiveContract | null;
  readonly map: ActiveTreasure | null;
}
const contract: Codec<ActiveContract> = as(
  fields({ i: text(MISSION_PATTERN), f: text(HARBOR_PATTERN), t: text(HARBOR_PATTERN), v: int(1, 1e5), d: time, l: list(int(1, 9), 9) }),
  ({ i, f, t, v, d, l }) => ({ id: i, from: f, to: t, value: v, dueAt: d, crates: l }),
  ({ id, from, to, value, dueAt, crates }) => ({ i: id, f: from, t: to, v: value, d: dueAt, l: crates }),
);
const CHESTS = ['chestPlain', 'chestIron', 'chestCrown'] as const satisfies readonly Chest[];
const treasure: Codec<ActiveTreasure> = as(
  fields({ i: text(MISSION_PATTERN), f: text(HARBOR_PATTERN), b: oneOf(CHESTS), l: text(HARBOR_PATTERN), c: int(0, MAX_INDEX) }),
  ({ i, f, b, l, c }) => ({ id: i, from: f, chest: b, island: l, dig: c }),
  ({ id, from, chest, island, dig }) => ({ i: id, f: from, b: chest, l: island, c: dig }),
);

/** Quem ficou com o que havia num ponto de achado, ou com um baú enterrado. */
export interface Claim {
  /** O ciclo do ponto. Um baú só tem o 0. */
  readonly cycle: number;
  readonly uid: string;
  /** Hora do servidor, em milissegundos. */
  readonly at: number;
}
const claim: Codec<Claim> = as(fields({ c: int(0, 1e7), u: uid, at: serverTime }), ({ c, u, at }) => ({ cycle: c, uid: u, at }), (it) => ({ c: it.cycle, u: it.uid, at: it.at }));
/** Até quando quem ficou com um achado pode pôr o volume no mapa, em milissegundos: a conexão pode cair entre as duas gravações. */
export const CLAIM_TIME = 60_000;
/** Um ponto que não passa na leitura não esconde os outros. */
const readClaims = (raw: unknown): ReadonlyMap<string, Claim> =>
  new Map(typeof raw === 'object' && raw !== null ? Object.entries(raw).flatMap(([key, value]) => { const it = claim.read(value); return it ? [[key, it] as const] : []; }) : []);

/** Pedidos de uma conta no minuto que começou em `since`. */
export interface Quota {
  readonly since: number;
  readonly requests: number;
  readonly wrongCodes: number;
}
const quota: Codec<Quota> = as(
  fields({ at: serverTime, n: int(0, 1e6), w: nullable(int(0, 1e6)) }),
  ({ at, n, w }) => ({ since: at, requests: n, wrongCodes: w ?? 0 }),
  (it) => ({ at: it.since, n: it.requests, w: it.wrongCodes || null }),
);

// Os caminhos.

/** Um nó do banco: onde fica e como se escreve e se lê. */
export interface NodeRef<T> {
  readonly path: string;
  write(value: T): Json;
  /** `null` se está vazio ou se não passa na leitura: dado estranho não quebra o quadro. */
  read(raw: unknown): T | null;
}
const node = <T>(path: string, { write, read }: Codec<T>): NodeRef<T> => ({ path, write, read: (raw) => read(raw) ?? null });

/** O valor como os outros o leem. */
export const settled = <T>({ write, read }: Pick<NodeRef<T>, 'write' | 'read'>, value: T): T => read(write(value)) ?? value;

const postKey = (post: Post): string => (post === 'helm' ? 'h' : post === 'table' ? 'm' : `c${post.slice(3)}`);
/** Horas de cada conexão de cada lugar, em milissegundos: tudo o que há em `on/{mapa}`. */
export type Presences = ReadonlyMap<number, Readonly<Record<string, number>>>;
const connections = dictionary(/^[^/]+$/, serverTime, 32);
/** Marca, no nome da conexão, o nó em que ela mede o relógio: não é presença. */
const CLOCK_MARK = '_t';
/** Um lugar que não passa na leitura não esconde os outros. */
function readPresences(raw: unknown): Presences {
  const seats = typeof raw === 'object' && raw !== null ? Object.entries(raw) : [];
  return new Map(seats.flatMap(([seat, value]) => {
    const read = Object.entries(connections.read(value) ?? {}).filter(([connection]) => !connection.endsWith(CLOCK_MARK));
    return read.length > 0 ? [[Number(seat), Object.fromEntries(read)] as const] : [];
  }));
}
const presence = (place: string, seat: number, connection: string): NodeRef<number> => node(`on/${place}/${seat}/${connection}`, serverTime);

/** Nós que não são de um mapa. */
export const ROOT = {
  slots: node<Readonly<Record<string, MapSlots>>>('slots', dictionary(MAP_ID_PATTERN, mapSlots, MAX_MAPS)),
  code: (code: string) => node(`codes/${code}`, text(CREW_ID_PATTERN)),
  quota: (uid: string) => node(`limits/${uid}`, quota),
  crew: (id: string) => node(`t/${id}`, crew),
  /** Presença no cais; a do mapa é `mapNodes(m).presence`. */
  presence: (crew: string, place: number, connection: string) => presence(crew, place, connection),
  /** A última saída de um lugar no cais: quem cai a grava em `onDisconnect`. A do mapa é `mapNodes(m).leftAt`. */
  leftAt: (crew: string, place: number) => node(`off/${crew}/${place}`, serverTime),
} as const;

const withId = (id: string): Codec<Cargo> => as(cargo, (it) => ({ id, ...it }), ({ kind, at }) => ({ kind, at }));
/** Um volume que não passa na leitura não esconde os outros. */
function readCargoes(raw: unknown): readonly Cargo[] {
  return typeof raw === 'object' && raw !== null ? Object.entries(raw).flatMap(([id, value]) => (isCargo(value) ? (withId(id).read(value) ?? []) : [])) : [];
}
const isCargo = (raw: unknown): boolean => typeof raw === 'object' && raw !== null && ['h', 's', 'g', 'w'].filter((key) => (raw as Record<string, unknown>)[key] != null).length === 1;

/** Os nós de um mapa. `n` é o navio, e `j`, o lugar do jogador. */
export function mapNodes(id: string) {
  const at = (...parts: readonly (string | number)[]): string => ['m', id, ...parts].join('/');
  return {
    root: at(),
    info: node(at('a'), mapInfo),
    /** Hora do servidor em que o farol foi aceso; `seaTime` a leva ao relógio do mar. */
    beacon: node(at('f'), serverTime),
    players: node<Readonly<Record<string, Player>>>(at('u'), dictionary(UID_PATTERN, player, MAX_PLAYERS)),
    player: (uid: string) => node(at('u', uid), player),
    ship: (n: ShipSlot) => node(at('b', n), shipInfo),
    presence: (j: number, connection: string) => presence(id, j, connection),
    /** Onde uma conexão grava a hora do servidor para medir o relógio. */
    clock: (j: number, connection: string) => presence(id, j, connection + CLOCK_MARK),
    /** Tudo o que há de presença no mapa, para escutar. */
    presences: { path: `on/${id}`, read: readPresences },
    leftAt: (j: number) => node(at('off', j), serverTime),

    /** `now`: instante no relógio do mar, para achar a volta do instante de cada amostra. */
    position: (j: number, now: () => number): NodeRef<Sample> => ({ path: at('p', j), write: writePosition, read: (raw) => readPosition(raw, now()) }),
    whereabouts: (j: number) => node(at('l', j), whereabouts),
    hands: (j: number) => node(at('h', j), hands),
    item: (j: number) => node(at('i', j), item),
    vitals: (j: number) => node(at('v', j), vitals),
    shots: (j: number) => at('s', j),
    shot: (j: number, seq: number) => node(at('s', j, seq % SHOT_RING), shot),

    lease: (n: ShipSlot) => node(at('q', n), lease),
    voyage: (n: ShipSlot) => node(at('r', n), voyage),
    sail: (n: ShipSlot, mast: number) => node(at('c', n, 's', mast), work(0, 1)),
    yard: (n: ShipSlot, mast: number) => node(at('c', n, 'y', mast), yard),
    helm: (n: ShipSlot) => node(at('c', n, 'h'), work(-1, 1)),
    anchor: (n: ShipSlot) => node(at('c', n, 'a'), work(0, 1)),

    stock: (n: ShipSlot, kind: StockKind) => node(at('e', n, 's', kind), int(0, MAX_STOCK)),
    cooked: (n: ShipSlot) => node(at('e', n, 'k'), list(meat, MAX_COOKED)),
    stove: (n: ShipSlot) => node(at('e', n, 'f'), stove),
    charge: (n: ShipSlot, gun: number) => node(at('e', n, 'c', gun), charge),
    aim: (n: ShipSlot, gun: number) => node(at('e', n, 'a', gun), aim),
    lamp: (n: ShipSlot, lamp: number) => node(at('e', n, 'l', lamp), bool),
    markers: (n: ShipSlot) => node(at('e', n, 'm'), list(marker, MAX_MARKERS)),
    view: (n: ShipSlot) => node(at('e', n, 'v'), view),
    /** Lugar de quem assumiu o posto. */
    post: (n: ShipSlot, post: Post) => node(at('e', n, 'p', postKey(post)), seat),

    damage: (n: ShipSlot) => node(at('d', n), damage),
    /** Um volume. A identidade dele é a própria chave. */
    cargo: (id: string): NodeRef<Cargo> => node(at('g', id), withId(id)),
    /** Toda a carga do mapa, para escutar. */
    cargoes: { path: at('g'), read: readCargoes },

    /** As missões do navio: o contrato e o mapa do tesouro dele. Só a API as escreve. */
    quests: (n: ShipSlot) => node<Quests>(at('k', n), fields({ contract: nullable(contract), map: nullable(treasure) })),
    contract: (n: ShipSlot) => node(at('k', n, 'contract'), contract),
    treasure: (n: ShipSlot) => node(at('k', n, 'map'), treasure),

    /** Quem ficou com um achado (`papagaio-rei.gruta.1`, `mar.3`) ou com um baú (`chestSpot`). */
    claim: (spot: string) => node(at('x', keyOf(spot)), claim),
    /** Todos, pela chave do ponto, para escutar. */
    claims: { path: at('x'), read: readClaims },
  } as const;
}
export type MapNodes = ReturnType<typeof mapNodes>;

/** O RTDB não aceita ponto em chave: `papagaio-rei.gruta.1` vira `papagaio-rei_gruta_1`. */
export const keyOf = (name: string): string => name.replaceAll('.', '_');
/** A identidade do volume que sai de um ponto num ciclo, e o contrário, ou `null` se o volume é outra coisa. */
export const findId = (map: string, spot: string, cycle: number): string => `${map}:${keyOf(spot)}:${cycle}`;
export function findFrom(id: string): { readonly map: string; readonly spot: string; readonly cycle: number } | null {
  const parts = /^([A-Za-z0-9]{6}):([a-z0-9-]+(?:_[a-z0-9-]+)+):(0|[1-9][0-9]{0,6})$/.exec(id);
  return parts && { map: parts[1], spot: parts[2].replaceAll('_', '.'), cycle: Number(parts[3]) };
}
/** O ponto que registra quem desenterrou o baú de uma missão: nenhuma ilha tem este nome. */
const CHEST_SPOT = 'bau.';
export const chestSpot = (mission: string): string => CHEST_SPOT + mission;

/** Limites que as regras do banco repetem. */
export const LIMITS = { positionLength: POSITION_LENGTH, maxCannon: MAX_CANNON, maxIndex: MAX_INDEX, maxStock: MAX_STOCK, maxCooked: MAX_COOKED, maxHoles: MAX_HOLES, itemKinds: STOCK_KINDS } as const;

// Tempo.
/** Hora do servidor, em milissegundos, no relógio do mar, em segundos; e o contrário. */
export const seaTime = (serverMs: number): number => (serverMs - SEA_EPOCH) / 1000;
export const serverMs = (t: number): number => t * 1000 + SEA_EPOCH;
/** Folga para o relógio de quem escreveu, em segundos. */
const AHEAD = 1;
/** Se um instante recebido em `now` não está no futuro nem é mais velho que `age`, em segundos. */
export const isTimely = (t: number, now: number, age = Infinity): boolean => t <= now + AHEAD && t >= now - age;

// Tráfego.
/** Bytes do WebSocket e do TLS em cada mensagem. */
const FRAME_BYTES = 26;
const encoder = new TextEncoder();
/** Bytes que se baixam quando o valor de um caminho escutado muda. */
export const messageBytes = (path: string, value: Json): number => FRAME_BYTES + encoder.encode(JSON.stringify({ t: 'd', d: { b: { p: path, d: value }, a: 'd' } })).length;
