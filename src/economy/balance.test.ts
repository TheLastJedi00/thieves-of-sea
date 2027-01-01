import { expect, it } from 'vitest';
import { SHIPS } from '../ships';
import type { ShipConfig } from '../ships/types';
import { HARBORS } from '../world/harbors';
import { ISLANDS, type Island } from '../world/islands';
import { destinationsOf } from './contracts';
import { CHEST_ODDS, CONTRACT_CRATES, crateValue, GOODS } from './prices';
import { sailingTime } from './trip';

/**
 * Ouro por hora de cada ganho, com o vento do mapa: 24 horas de saída em cada posto, velas bem orientadas e sem o bônus.
 * É a tabela da spec 019; mudou preço, navio ou vento, ela muda junto.
 */

/** Segundos com um volume, ida e volta: entre o navio e a Feitoria, e entre o navio e uma ilha. */
const DOCK = 63;
const SHORE = 132;
const DIG = 12;
/** Hipótese: reconhecer a ilha na mesa do capitão e, em terra, achar o X. */
const SEARCH = 5 * 60;
/** Tripulação de cada navio na conta, e as partes do ouro. */
const CREW: Readonly<Record<string, number>> = { sloop: 1, brigantine: 2, galleon: 4 };
/** Dos lugares de achado, 40% estão vazios. */
const FULL_SPOTS = 0.6;
const NOW = 31_589_000;
const HOURS = Array.from({ length: 24 }, (_, k) => NOW + k * 3600);

type Point = { readonly x: number; readonly z: number };
const mean = (values: readonly number[]): number => values.reduce((a, b) => a + b, 0) / values.length;
const between = (a: Point, b: Point): number => Math.hypot(a.x - b.x, a.z - b.z);

/** Segundos de um percurso fechado ou não, pelos pontos em ordem. */
function route(ship: ShipConfig, points: readonly Point[], start: number): number {
  let t = start;
  for (let i = 1; i < points.length; i++) t += sailingTime(ship, points[i - 1], points[i], t, { best: 1 });
  return t - start;
}
/** Segundos para `people` levarem `count` volumes: cada um leva o seu. */
const carry = (count: number, people: number, each: number): number => Math.ceil(count / people) * each;

/** Ilhas em que se busca algo, das mais perto às mais longe do posto. */
const near = (from: Point, fits: (island: Island) => boolean): Island[] => ISLANDS.filter((it) => it.kind !== 'outpost' && fits(it)).sort((a, b) => between(from, a) - between(from, b));

interface Earning {
  readonly gold: number;
  readonly seconds: number;
}
type Trip = (ship: ShipConfig, people: number, from: (typeof HARBORS)[number], t: number) => Earning;

const delivery = (third: 0 | 1 | 2): Trip => (ship, people, { id, place }, t) => {
  const list = destinationsOf(id);
  const own = list.slice(Math.round((third * list.length) / 3), Math.round(((third + 1) * list.length) / 3));
  const trips = own.map(({ to, meters }) => ({ gold: CONTRACT_CRATES * crateValue(meters), seconds: route(ship, [place, HARBORS.find((it) => it.id === to)!.place], t) + 2 * carry(CONTRACT_CRATES, people, DOCK) }));
  return { gold: mean(trips.map(({ gold }) => gold)), seconds: mean(trips.map(({ seconds }) => seconds)) };
};

const treasure: Trip = (ship, people, { place }, t) => {
  const big = near(place, ({ kind }) => kind === 'large' || kind === 'medium');
  const close = big.filter((island) => between(place, island) <= 2500);
  const choices = close.length >= 5 ? close : big.filter((island) => between(place, island) <= 4000);
  const gold = (Object.keys(CHEST_ODDS) as (keyof typeof CHEST_ODDS)[]).reduce((sum, kind) => sum + CHEST_ODDS[kind] * GOODS[kind].gold, 0);
  return { gold, seconds: mean(choices.map((island) => route(ship, [place, island, place], t))) + SEARCH + SHORE + DIG / Math.min(people, 2) + DOCK };
};

const salvage: Trip = (ship, people, { place }, t) => {
  const first = near(place, ({ finds }) => (finds?.length ?? 0) >= 2).slice(0, 3);
  const objects = 6;
  return { gold: objects * 130, seconds: route(ship, [place, ...first, place], t) + carry(Math.round(objects / FULL_SPOTS), people, SHORE) + carry(objects, people, DOCK) };
};

const TRIPS = { 'Entrega curta': delivery(0), 'Entrega média': delivery(1), 'Entrega longa': delivery(2), Tesouro: treasure, Salvados: salvage };

/** A tabela da spec: ouro por hora na Chalupa, no Bergantim e no Galeão. */
const TABLE: Readonly<Record<keyof typeof TRIPS, readonly number[]>> = {
  'Entrega curta': [1340, 1230, 970],
  'Entrega média': [1325, 1115, 860],
  'Entrega longa': [1310, 1140, 905],
  Tesouro: [1280, 1050, 870],
  Salvados: [965, 1110, 1020],
};
const TOLERANCE = 0.05;
/** Saque: metade dos ataques vence, por uma carga alheia de 650, em 25 ou 34 minutos. */
const RAID = (0.5 * 650) / ((25 + 34) / 2 / 60);

const rateOf = (trip: Trip, ship: ShipConfig): number => mean(HARBORS.flatMap((harbor) => HOURS.map((t) => {
  const { gold, seconds } = trip(ship, CREW[ship.id], harbor, t);
  return (gold / seconds) * 3600;
})));
const RATES = Object.entries(TRIPS).map(([name, trip]) => ({ name: name as keyof typeof TRIPS, rates: SHIPS.map((ship) => rateOf(trip, ship)) }));

it('cada ganho rende o que a tabela diz', () => {
  for (const { name, rates } of RATES) rates.forEach((rate, i) => expect(Math.abs(rate / TABLE[name][i] - 1), `${name}, ${SHIPS[i].name}: ${Math.round(rate)}`).toBeLessThanOrEqual(TOLERANCE));
});

it('todo ganho pacífico fica perto de 1.000 por hora, e nenhum domina', () => {
  for (const [i, { name }] of SHIPS.entries()) {
    const rates = RATES.map(({ rates }) => rates[i]);
    expect(Math.min(...rates), name).toBeGreaterThan(800);
    expect(Math.max(...rates), name).toBeLessThan(1400);
    expect(Math.max(...rates) / Math.min(...rates), name).toBeLessThan(1.45);
  }
  // A Chalupa rende mais em viagens; nos salvados, mais braços compensam o navio lento.
  const [sloop, , galleon] = RATES.find(({ name }) => name === 'Entrega média')!.rates;
  expect(sloop).toBeGreaterThan(galleon);
  const salvaged = RATES.find(({ name }) => name === 'Salvados')!.rates;
  expect(salvaged[2]).toBeGreaterThan(salvaged[0]);
});

it('o saque rende menos que qualquer ganho pacífico', () => {
  expect(RAID).toBeCloseTo(661, 0);
  for (const { rates } of RATES) for (const rate of rates) expect(rate).toBeGreaterThan(RAID);
});
