import { describe, expect, it } from 'vitest';
import { fullStock, type StockKind } from '../items/items';
import type { WalletReply } from '../net/api';
import type { ActiveContract, ActiveTreasure } from '../net/schema';
import { SHIPS } from '../ships';
import { buyerCounter, contractLine, dyerCounter, grocerCounter, saleOffer, type Counter } from './counter';
import { offersAt } from './contracts';
import { LOOKS, lookOf } from './prices';

const T = 31_400_000;
const sloop = SHIPS.find(({ id }) => id === 'sloop')!;
const wallet = (over: Partial<WalletReply> = {}): WalletReply => ({ gold: 5000, owned: [], livery: '0.0.0.0.0', outfit: 0, ...over });
const contract: ActiveContract = { id: 'abcDEF012345', from: 'porto-do-meio', to: offersAt('porto-do-meio', T)[0].to, value: 120, dueAt: T + 600, crates: [1, 2] };
const row = ({ tabs }: Counter, id: string) => tabs.flatMap(({ rows }) => rows).find((it) => it.id === id)!;

describe('a Feitoria', () => {
  it('oferece os três contratos da hora, com o total e o prazo deste navio', () => {
    const [{ rows }] = buyerCounter('porto-do-meio', null, sloop, T).tabs;
    expect(rows.map(({ deal }) => deal)).toEqual(offersAt('porto-do-meio', T).map(({ to }) => ({ kind: 'accept', to })));
    for (const { detail } of rows) expect(detail).toMatch(/^\d,\d km · 2 caixotes · \d+ min$/);
  });
  it('com uma entrega em curso, só mostra a dela, e desistir pede confirmação', () => {
    const [{ rows }] = buyerCounter('porto-do-meio', contract, sloop, T).tabs;
    expect(rows).toHaveLength(1);
    expect(rows[0].deal).toEqual({ kind: 'abandon', mission: contract.id });
    expect(rows[0].confirm).toBeDefined();
  });
  it('o prazo corre em minutos e segundos, e estourado diz quanto paga', () => {
    expect(contractLine(contract, T)).toMatch(/2 caixotes · 10:00$/);
    expect(contractLine({ ...contract, crates: [2] }, T + 541)).toMatch(/1 caixote · 0:59$/);
    expect(contractLine(contract, T + 601)).toMatch(/atrasado, paga 60%$/);
  });
  it('dá um mapa do tesouro ao lado das entregas, e deixa desistir do que se tem', () => {
    const tab = (map: ActiveTreasure | null = null) => buyerCounter('porto-do-meio', contract, sloop, T, map).tabs[1];
    expect(tab().rows).toEqual([expect.objectContaining({ name: 'Mapa do tesouro', status: 'De graça', deal: { kind: 'map' } })]);
    const map = { id: 'ABCdef012345', from: 'porto-do-meio', chest: 'chestIron', island: 'papagaio-rei', dig: 0 } as const;
    const [row] = tab(map).rows;
    expect(row).toMatchObject({ name: 'Baú de ferro', status: '450 de ouro', deal: { kind: 'abandon', mission: map.id, map: true } });
    expect(row.confirm).toBeDefined();
    expect(JSON.stringify(row)).not.toMatch(/papagaio/i);
  });

  it('o caixote próprio só vale no destino; o alheio, quem diz é a API', () => {
    const crate = { id: `${contract.id}:1`, kind: 'contract' };
    expect(saleOffer(crate, contract.to, contract, T)).toEqual({ name: 'Caixote', value: '120 de ouro', sells: true });
    expect(saleOffer(crate, contract.to, contract, T + 601).value).toBe('72 de ouro');
    expect(saleOffer(crate, contract.from, contract, T).sells).toBe(false);
    expect(saleOffer(crate, contract.to, null, T)).toEqual({ name: 'Caixote alheio', value: null, sells: true });
    expect(saleOffer({ id: 'x', kind: 'chestIron' }, contract.to, null, T).value).toBe('450 de ouro');
    expect(saleOffer({ id: 'teste', kind: 'crate' }, contract.to, null, T).sells).toBe(false);
  });
});

describe('o Armazém', () => {
  const basic = fullStock(sloop.stores);
  const holding = (fresh: Partial<Record<StockKind, number>>) => ({ ...basic, fresh: { ...basic.fresh, ...fresh } });
  it('vende até o dobro do básico, e nunca mais do que cabe ou do que se pode pagar', () => {
    const { ball } = basic.fresh;
    expect(row(grocerCounter(basic, sloop.stores, wallet()), 'ball').deal).toEqual({ kind: 'supply', item: 'ball', count: 4 });
    expect(row(grocerCounter(holding({ ball: 2 * ball - 1 }), sloop.stores, wallet()), 'ball').deal).toMatchObject({ count: 1 });
    expect(row(grocerCounter(holding({ ball: 2 * ball }), sloop.stores, wallet()), 'ball')).toMatchObject({ status: 'Cheio', deal: null });
    expect(row(grocerCounter(basic, sloop.stores, wallet({ gold: 9 })), 'ball').deal).toMatchObject({ count: 2 });
    expect(row(grocerCounter(basic, sloop.stores, wallet({ gold: 9 })), 'bomb')).toMatchObject({ status: 'Faltam 11', deal: null });
  });
  it('avisa do naufrágio antes da compra', () => expect(grocerCounter(basic, sloop.stores, wallet()).note).toMatch(/básico se perde/));
  it('sozinho, dá de graça só o que falta para o básico', () => {
    const counter = grocerCounter(holding({ ball: 3 }), sloop.stores, 'free');
    expect(row(counter, 'ball').deal).toEqual({ kind: 'supply', item: 'ball', count: basic.fresh.ball - 3 });
    expect(row(counter, 'bomb').deal).toBeNull();
  });
});

describe('o Ateliê', () => {
  it('tem todas as opções de cada categoria, com nome, e a de graça', () => {
    const { tabs } = dyerCounter(wallet(), null);
    for (const { id, rows } of tabs) {
      expect(rows).toHaveLength(LOOKS[id as keyof typeof LOOKS].options + 1);
      expect(new Set(rows.map(({ name }) => name)).size).toBe(rows.length);
    }
  });
  it('diz "Em uso", "Seu", quanto falta e o preço', () => {
    const counter = dyerCounter(wallet({ gold: 900, owned: ['flag.1', 'flag.2'], livery: '1.0.0.0.0' }), '1.0.0.0.0');
    expect([1, 2, 3].map((i) => row(counter, `flag.${i}`).status)).toEqual(['Em uso', 'Seu', '400 de ouro']);
    expect(row(counter, 'hull.1')).toMatchObject({ status: 'Faltam 600', deal: null });
  });
  it('a partir de 1.000 pede um segundo toque', () => {
    const counter = dyerCounter(wallet({ gold: 9000 }), null);
    for (const { rows } of counter.tabs) for (const { id, confirm, deal } of rows) if (deal?.kind === 'look' && deal.buy) expect(confirm !== undefined, id).toBe(lookOf(deal.buy)!.gold >= 1000);
  });
  it('comprar já veste, sobre o que é da própria conta, e não sobre o que o colega pôs no navio', () => {
    const counter = dyerCounter(wallet({ owned: ['trim.2'], livery: '0.2.0.0.0' }), '5.5.5.5.5');
    expect(row(counter, 'flag.3').deal).toEqual({ kind: 'look', buy: 'flag.3', wear: { livery: '3.2.0.0.0' } });
    expect(row(counter, 'trim.2')).toMatchObject({ status: 'Seu', deal: { buy: null } });
  });
  it('quem tem um conjunto usa também cada parte dele', () => {
    const counter = dyerCounter(wallet({ owned: ['set.2'] }), null);
    expect(row(counter, 'flag.10')).toMatchObject({ status: 'Seu', trying: '10.0.0.0.0' });
    expect(row(counter, 'set.2').trying).toBe('10.8.10.10.10');
  });
  it('sem a carteira, mostra os preços e não deixa comprar', () => {
    const { tabs } = dyerCounter(null, null);
    for (const { rows } of tabs) for (const { deal } of rows) expect(deal).toBeNull();
  });
});
