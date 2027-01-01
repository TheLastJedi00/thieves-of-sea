import { describe, expect, it } from 'vitest';
import { SHIPS } from '../ships';
import { HARBORS } from '../world/harbors';
import { contractAt, cratePay, destinationsOf, MAX_CONTRACT, OFFER_TIME, offersAt, type Contract } from './contracts';
import { crateValue } from './prices';
import { sailingTime } from './trip';

const NOW = 31_589_000;
const placeOf = (id: string) => HARBORS.find((it) => it.id === id)!.place;
const metersBetween = (a: string, b: string): number => Math.hypot(placeOf(a).x - placeOf(b).x, placeOf(a).z - placeOf(b).z);

describe('ofertas da Feitoria', () => {
  it('todo posto tem pelo menos quatro destinos a até 6 km', () => {
    for (const { id } of HARBORS) {
      const list = destinationsOf(id);
      expect(list.length, id).toBeGreaterThanOrEqual(4);
      expect(list.map(({ meters }) => meters)).toEqual([...list.map(({ meters }) => meters)].sort((a, b) => a - b));
      for (const { to, meters } of list) expect(Math.abs(meters - metersBetween(id, to))).toBeLessThan(1e-6);
    }
  });

  it('são sempre três, para lugares diferentes, da mais perto à mais longe', () => {
    for (const { id } of HARBORS) {
      for (let k = 0; k < 60; k++) {
        const offers = offersAt(id, NOW + k * OFFER_TIME);
        expect(offers).toHaveLength(3);
        expect(new Set(offers.map(({ to }) => to)).size).toBe(3);
        expect(offers.every(({ to }) => to !== id)).toBe(true);
        expect(offers[0].meters).toBeLessThan(offers[1].meters);
        expect(offers[1].meters).toBeLessThan(offers[2].meters);
        expect(offers[2].meters).toBeLessThanOrEqual(MAX_CONTRACT);
        for (const { value, meters } of offers) expect(value).toBe(crateValue(meters));
      }
    }
  });

  it('valem para todos por 24 minutos, e depois mudam', () => {
    const start = Math.floor(NOW / OFFER_TIME) * OFFER_TIME;
    expect(offersAt('porto-do-meio', start)).toEqual(offersAt('porto-do-meio', start + OFFER_TIME - 0.01));
    const seen = new Set(Array.from({ length: 30 }, (_, k) => offersAt('porto-do-meio', start + k * OFFER_TIME).map(({ to }) => to).join()));
    expect(seen.size).toBeGreaterThan(3);
  });

  it('posto desconhecido não oferece nada, e só se aceita o que está na lista', () => {
    expect(offersAt('atlantida', NOW)).toEqual([]);
    const [offer] = offersAt('porto-do-meio', NOW);
    expect(contractAt('porto-do-meio', offer.to, SHIPS[0], NOW)).toMatchObject({ from: 'porto-do-meio', to: offer.to, value: offer.value });
    const offered = offersAt('porto-do-meio', NOW).map(({ to }) => to);
    const other = HARBORS.find(({ id }) => id !== 'porto-do-meio' && !offered.includes(id))!;
    expect(contractAt('porto-do-meio', other.id, SHIPS[0], NOW)).toBeNull();
  });
});

describe('prazo', () => {
  it.each(SHIPS.map((ship) => [ship.name, ship] as const))('no %s, dá para cumprir a qualquer hora, sozinho e sem o bônus das velas', (_, ship) => {
    for (const { id } of HARBORS) {
      for (let k = 0; k < 24; k++) {
        const t = NOW + k * 3600;
        for (const { to } of offersAt(id, t)) {
          const { dueAt } = contractAt(id, to, ship, t)!;
          // Levar os dois caixotes ao navio, navegar e levá-los à Feitoria.
          const arrival = t + 126 + sailingTime(ship, placeOf(id), placeOf(to), t + 126, { best: 1 }) + 126;
          expect(dueAt - arrival, `${id} a ${to}`).toBeGreaterThan(120);
        }
      }
    }
  });

  it('o navio mais lento tem mais tempo', () => {
    const { to } = offersAt('porto-do-meio', NOW)[2];
    const [sloop, , galleon] = SHIPS.map((ship) => contractAt('porto-do-meio', to, ship, NOW)!.dueAt);
    expect(galleon).toBeGreaterThan(sloop);
  });
});

describe('quanto paga um caixote', () => {
  const offer = offersAt('porto-do-meio', NOW)[1];
  const contract: Contract = contractAt('porto-do-meio', offer.to, SHIPS[0], NOW)!;
  const own = { own: true, post: contract.to, t: contract.dueAt };

  it('inteiro no destino e no prazo, 60% depois dele', () => {
    expect(cratePay(contract, own)).toBe(contract.value);
    expect(cratePay(contract, { ...own, t: contract.dueAt + 0.1 })).toBe(Math.round(contract.value * 0.6));
  });

  it('a tripulação do contrato só entrega no destino', () => {
    for (const { id } of HARBORS) if (id !== contract.to) expect(cratePay(contract, { ...own, post: id })).toBeNull();
  });

  it('o alheio paga 60% pela distância, sem passar do contrato, e a origem não o compra', () => {
    expect(cratePay(contract, { ...own, own: false, post: contract.from })).toBeNull();
    for (const { id } of HARBORS) {
      if (id === contract.from) continue;
      const pay = cratePay(contract, { ...own, own: false, post: id })!;
      expect(pay).toBe(Math.min(contract.value, Math.round(0.6 * crateValue(metersBetween(contract.from, id)))));
    }
    // Entregá-lo a um cúmplice no destino rende menos que cumprir o contrato.
    expect(cratePay(contract, { ...own, own: false })!).toBeLessThan(contract.value);
  });

  it('num posto que não existe, nada', () => {
    expect(cratePay(contract, { ...own, own: false, post: 'atlantida' })).toBeNull();
  });
});
