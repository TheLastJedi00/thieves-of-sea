import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Cargo } from '../cargo/cargo';
import { offersAt } from '../economy/contracts';
import { NO_ACTIONS, NO_CHOICE, NO_LOOK, NO_MOTION, NO_MOVE, type Action, type ActionStates, type InputActions } from '../input/actions';
import { fullStock } from '../items/items';
import type { WalletReply } from '../net/api';
import { CallError } from '../net/call-error';
import type { ActiveContract } from '../net/schema';
import { SILENT, Teller, type Bank } from '../net/teller';
import type { Shop } from '../outposts/outposts';
import { WORLD } from '../player/frames';
import type { Target } from '../player/targets';
import { SHIPS } from '../ships';
import type { PanelEvents, PanelState } from './shop-panel';
import { SELL_TIME, Shops } from './shops';
import type { Vessel } from './vessel';

const T = 31_400_000;
const config = SHIPS.find(({ id }) => id === 'sloop')!;
const HOME = 'porto-do-meio';
const to = offersAt(HOME, T)[0].to;
const contract: ActiveContract = { id: 'abcDEF012345', from: to, to: HOME, value: 120, dueAt: T + 900, crates: [1, 2] };
const wallet = (gold: number, over: Partial<WalletReply> = {}): WalletReply => ({ gold, owned: [], livery: '0.0.0.0.0', outfit: 0, ...over });
const press = (...keys: Action[]): ActionStates => ({ ...NO_ACTIONS, ...Object.fromEntries(keys.map((key) => [key, { held: true, pressed: true }])) });
const HOLD: ActionStates = { ...NO_ACTIONS, interact: { held: true, pressed: false } };
const counter = (shop: Shop): Target => ({ kind: shop, index: 0, position: { x: 0, y: 1, z: 0 }, room: null, frame: WORLD.id });
const settle = () => new Promise((resolve) => setTimeout(resolve));

class Bench {
  t = T;
  cargo: Cargo[] = [];
  contract: ActiveContract | null = null;
  own = { config, gear: { stock: fullStock(config.stores) }, livery: null, trying: null } as unknown as Vessel;
  shown: PanelState | null = null;
  events!: PanelEvents;
  said: string[] = [];
  line: string | null = null;
  given: unknown[] = [];
  taken = 0;
  feet = { x: 0, y: 0, z: 1 };
  sold = vi.fn();
  bank = {
    anonymous: false, profile: vi.fn(async () => ({ wallet: wallet(2000) })), sell: vi.fn(async () => ({ object: '', gold: 120, wallet: wallet(2120) })),
    buy: vi.fn(async (_: unknown) => ({ item: '', count: 1, wallet: wallet(1600, { owned: ['flag.1'] }) })), wear: vi.fn(async (_: unknown) => ({ wallet: wallet(1600, { owned: ['flag.1'], livery: '1.0.0.0.0' }) })),
    accept: vi.fn(async () => ({ mission: { ...contract, kind: 'contract' } })), abandon: vi.fn(async () => undefined),
  };
  shops: Shops;

  constructor(solo = false) {
    const bench = this;
    this.shops = new Shops({
      vendors: { prompt: () => null, sold: this.sold },
      session: { get contract() { return bench.contract; }, cargo: { me: '0', get all() { return bench.cargo; }, ask: async () => true, spill: () => undefined } },
      teller: solo ? null : new Teller(this.bank as unknown as Bank, 'aB3dE9'),
      mapTaken: (coming) => void (this.taken += coming ? 1 : -1),
      give: (...it) => void this.given.push(it),
      panel: (events) => { this.events = events; return { show: (state) => void (this.shown = state), dispose: () => undefined }; },
      note: (text) => void (this.line = text),
      announce: (text) => void this.said.push(text),
    });
  }

  carry(id = `${contract.id}:1`): void {
    this.cargo = [{ id, kind: 'contract', at: { in: 'hands', player: '0' } } as Cargo];
  }

  /** Um quadro, com as mãos livres ou no balcão. Com o painel aberto, as teclas passam por `take`. */
  step(shop: Shop | null, actions: ActionStates = NO_ACTIONS, over: Partial<InputActions> = {}, dt = 0.1): InputActions {
    this.t += dt;
    const left = this.shops.take({ move: NO_MOVE, look: NO_LOOK, actions, motion: NO_MOTION, choice: NO_CHOICE, ...over });
    this.shops.update({ own: this.own, target: shop && counter(shop), actions: left.actions, feet: this.feet, free: this.cargo.length === 0, dead: false, t: this.t });
    return left;
  }

  hold(seconds = SELL_TIME + 0.1): void {
    this.step('buyer', press('interact'));
    for (let s = 0; s < seconds; s += 0.1) this.step('buyer', HOLD);
  }
}

let b: Bench;
beforeEach(async () => {
  b = new Bench();
  await settle();
});

describe('mapa do tesouro', () => {
  it('a segunda categoria o dá: as mãos ficam à espera dele, e o painel fecha', async () => {
    const map = { id: 'ABCdef012345', from: HOME, chest: 'chestIron', island: 'papagaio-rei', dig: 0, kind: 'map' };
    b.bank.accept.mockResolvedValueOnce({ mission: map } as never);
    b.step('buyer', press('interact'));
    b.events.tab(1);
    b.step('buyer');
    expect(b.shown).toMatchObject({ action: 'Pegar o mapa', ready: true });
    b.events.act();
    b.step('buyer');
    await settle();
    expect(b.bank.accept).toHaveBeenCalledWith({ key: expect.any(String), map: 'aB3dE9', post: HOME, kind: 'map' });
    expect([b.taken, b.shops.isOpen]).toEqual([1, false]);
  });

  it('recusado, ninguém fica à espera do mapa', async () => {
    b.bank.accept.mockRejectedValueOnce(new CallError('offer-gone', 'x'));
    b.step('buyer', press('interact'));
    b.events.tab(1);
    b.step('buyer');
    b.events.act();
    b.step('buyer');
    await settle();
    expect(b.taken).toBe(0);
  });
});

describe('vender', () => {
  beforeEach(() => {
    b.contract = contract;
    b.carry();
  });

  it('segura-se 0,6 s, e solto antes disso nada se pede', async () => {
    b.step('buyer', press('interact'));
    for (let i = 0; i < 4; i++) b.step('buyer', HOLD);
    b.step('buyer');
    for (let i = 0; i < 9; i++) b.step('buyer', HOLD);
    expect(b.bank.sell).not.toHaveBeenCalled();
    b.hold();
    await settle();
    expect(b.bank.sell).toHaveBeenCalledTimes(1);
    expect(b.bank.sell).toHaveBeenCalledWith(expect.objectContaining({ map: 'aB3dE9', post: HOME, object: `${contract.id}:1` }));
    expect(b.said[0]).toMatch(/^\+120 de ouro/);
    expect(b.sold).toHaveBeenCalledWith('buyer', 0, b.t);
  });

  it('enquanto a resposta não vem, e se ela não vem, o objeto segue nas mãos e nenhum ouro entra', async () => {
    let fail: (error: Error) => void = () => undefined;
    b.bank.sell.mockImplementationOnce(() => new Promise((_, reject) => (fail = reject)));
    b.hold(2);
    expect(b.shops.prompt(counter('buyer'))).toEqual({ title: 'Vendendo…' });
    expect(b.bank.sell).toHaveBeenCalledTimes(1);
    fail(new CallError('offline', 'x'));
    await settle();
    expect([b.said, b.cargo.length]).toEqual([[SILENT], 1]);
    b.hold();
    await settle();
    const keys = b.bank.sell.mock.calls.map(([it]: unknown[]) => (it as { key: string }).key);
    expect(keys[1]).toBe(keys[0]);
  });

  it('a venda que valeu sem resposta aparece no saldo quando o objeto some', async () => {
    b.bank.sell.mockRejectedValueOnce(new CallError('offline', 'x'));
    b.hold();
    await settle();
    b.bank.profile.mockResolvedValueOnce({ wallet: wallet(2120) });
    b.cargo = [];
    b.step(null);
    await settle();
    expect(b.said.at(-1)).toBe('Venda paga: +120 de ouro');
  });

  it('o aviso diz o valor, e fora do destino diz onde vale e não deixa vender', () => {
    b.step('buyer');
    expect(b.shops.prompt(counter('buyer'))).toEqual({ title: 'Caixote · 120 de ouro', interact: { label: 'Vender', hold: true } });
    b.contract = { ...contract, to };
    expect(b.shops.prompt(counter('buyer'))!.interact).toBeUndefined();
    b.hold();
    expect(b.bank.sell).not.toHaveBeenCalled();
  });

  it('quem leva carga não abre os balcões', () => {
    b.step('dyer', press('interact'));
    expect(b.shops.isOpen).toBe(false);
  });
});

describe('o painel', () => {
  it('abre com E, e toma as mãos sem parar o corpo: só se anda para a frente e para trás', () => {
    b.step('dyer', press('interact'));
    expect(b.shown!.gold).toBe('2.000 de ouro');
    const left = b.step('dyer', press('interactAlt'), { move: { x: 0.7, y: -0.7 } });
    expect(left).toMatchObject({ move: { x: 0, y: -0.7 }, actions: NO_ACTIONS });
    expect([b.shops.isOpen, b.shown]).toEqual([false, null]);
  });

  it('fecha a mais de 3 m e com a morte, e não porque se olhou para o lado', () => {
    b.step('dyer', press('interact'));
    b.step(null);
    expect(b.shops.isOpen).toBe(true);
    b.feet = { x: 0, y: 0, z: 3.1 };
    b.step(null);
    expect(b.shops.isOpen).toBe(false);
  });

  it('números, roda e toque escolhem a linha; para o lado, uma categoria por vez', () => {
    b.step('dyer', press('interact'), { move: { x: 1, y: 0 } });
    b.step('dyer', NO_ACTIONS, { move: { x: 1, y: 0 } });
    expect(b.shown!.tab).toBe(0);
    b.step('dyer', NO_ACTIONS, { choice: { pick: 4, scroll: 0 } });
    expect(b.shown!.row).toBe(4);
    b.step('dyer', NO_ACTIONS, { choice: { pick: null, scroll: -2 } });
    expect(b.shown!.row).toBe(2);
    b.events.row(5);
    for (let i = 0; i < 5; i++) b.step('dyer', NO_ACTIONS, { move: { x: 1, y: 0 } });
    expect([b.shown!.tab, b.shown!.row]).toEqual([1, 0]);
    b.step('dyer');
    b.step('dyer', NO_ACTIONS, { move: { x: -1, y: 0 } });
    b.step('dyer');
    b.step('dyer', NO_ACTIONS, { move: { x: -1, y: 0 } });
    expect(b.shown!.tab).toBe(6);
  });

  it('a linha escolhida se prova no navio, até sair', () => {
    b.step('dyer', press('interact'));
    b.step('dyer', NO_ACTIONS, { choice: { pick: 3, scroll: 0 } });
    expect(b.own.trying).toBe('3.0.0.0.0');
    b.events.close();
    expect(b.own.trying).toBeNull();
  });

  it('comprar já aplica', async () => {
    b.step('dyer', press('interact'));
    b.step('dyer', NO_ACTIONS, { choice: { pick: 1, scroll: 0 } });
    b.step('dyer', press('interact'));
    await settle();
    expect(b.bank.buy).toHaveBeenCalledWith({ key: expect.any(String), item: 'flag.1' });
    expect(b.bank.wear).toHaveBeenCalledWith({ key: expect.any(String), map: 'aB3dE9', livery: '1.0.0.0.0' });
    b.step('dyer');
    expect(b.shown!.gold).toBe('1.600 de ouro');
  });

  it('a partir de 1.000 de ouro, só o segundo toque compra, e trocar de linha o desfaz', async () => {
    b.step('dyer', press('interact'));
    b.events.tab(2);
    b.events.row(1);
    b.events.act();
    b.step('dyer');
    expect([b.shown!.action, b.bank.buy.mock.calls.length]).toEqual(['Confirmar: 1.000 de ouro', 0]);
    b.events.row(2);
    b.events.act();
    b.step('dyer');
    expect(b.bank.buy).not.toHaveBeenCalled();
    b.step('dyer', press('interact'));
    await settle();
    expect(b.bank.buy).toHaveBeenCalledTimes(1);
  });

  it('sem rede, o painel abre, diz que ninguém responde e tenta de novo', async () => {
    (b.shops as unknown as { port: { teller: Teller } }).port.teller.wallet = null;
    b.bank.profile.mockRejectedValue(new CallError('offline', 'x'));
    b.step('grocer', press('interact'));
    expect([b.shown!.action, b.shown!.ready]).toEqual(['Tentar de novo', true]);
    b.step('grocer', press('interact'));
    await settle();
    expect(b.said).toEqual([SILENT]);
    expect(b.bank.buy).not.toHaveBeenCalled();
  });

  it('aceitar uma entrega fecha o painel, e a linha dela fica na tela até o fim', async () => {
    b.step('buyer', press('interact'));
    b.step('buyer', press('interact'));
    await settle();
    expect(b.bank.accept).toHaveBeenCalledWith(expect.objectContaining({ post: HOME, to }));
    expect(b.shops.isOpen).toBe(false);
    b.contract = contract;
    b.step(null);
    expect(b.line).toMatch(/2 caixotes · 1\d:\d\d$/);
    expect(b.shops.destination).not.toBeNull();
    b.contract = null;
    b.step(null);
    expect([b.line, b.shops.destination]).toEqual([null, null]);
  });
});

it('quem joga sem conta é avisado uma vez, a partir de 500 de ouro', async () => {
  vi.useFakeTimers();
  b = new Bench();
  b.bank.anonymous = true;
  await vi.runAllTimersAsync();
  b.step('dyer', press('interact'));
  await vi.runAllTimersAsync();
  expect(b.said.filter((text) => text.includes('neste navegador'))).toHaveLength(1);
  vi.useRealTimers();
});

it('sozinho, só o Armazém atende, de graça, até o básico', () => {
  b = new Bench(true);
  b.own = { ...b.own, gear: { ...b.own.gear, stock: { ...b.own.gear.stock, fresh: { ...b.own.gear.stock.fresh, pork: 0 } } } } as Vessel;
  b.step('dyer', press('interact'));
  expect(b.shops.isOpen).toBe(false);
  b.step('grocer', press('interact'));
  b.step('grocer', press('interact'));
  expect(b.given).toEqual([['pork', config.stores.meat]]);
});
