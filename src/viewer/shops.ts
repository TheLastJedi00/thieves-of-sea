import { carriedBy } from '../cargo/cargo';
import type { CargoDesk } from '../cargo/desk';
import type { Prompt } from '../controls/operator';
import { buyerCounter, contractLine, dyerCounter, goldText, grocerCounter, harborName, saleOffer, SOLO_NOTE, type Counter, type Deal, type Row } from '../economy/counter';
import { NO_ACTIONS, NO_CHOICE, type ActionStates, type InputActions } from '../input/actions';
import type { StockKind } from '../items/items';
import type { Session } from '../net/session';
import { refusalText, type Teller } from '../net/teller';
import { OUTPOSTS } from '../outposts/data';
import { SHOPS, type Shop } from '../outposts/outposts';
import { counterLabel, spoken } from '../outposts/talk';
import { stepHold, type HoldTask } from '../player/hold-task';
import type { Vec3 } from '../player/nav';
import type { Target } from '../player/targets';
import { HARBORS } from '../world/harbors';
import type { PanelEvents, PanelState } from './shop-panel';
import type { Vendors } from './vendors';
import type { Vessel } from './vessel';

/** Quanto se segura para vender, em segundos, e a que distância do balcão ele se fecha, em metros. */
export const SELL_TIME = 0.6;
export const LEAVE_REACH = 3;
/** Ouro a partir do qual se lembra quem joga de que a conta só existe neste navegador. */
export const ANONYMOUS_GOLD = 500;
const ANONYMOUS = 'O seu ouro só existe neste navegador. Vincule o Google em “Apelido e conta”.';
/** Quanto o direcional vai para o lado até trocar de categoria, e quanto volta até poder trocar de novo. */
const TURN = { on: 0.8, off: 0.4 } as const;

const isShop = (kind: string | undefined): kind is Shop => (SHOPS as readonly (string | undefined)[]).includes(kind);

export interface ShopsPort {
  readonly vendors: Pick<Vendors, 'prompt' | 'sold'> | null;
  readonly session: Pick<Session, 'contract'> & Partial<Pick<Session, 'treasures' | 'slot'>> & { readonly cargo: CargoDesk };
  /** Quem fala com a API, ou `null` para quem está sozinho. */
  readonly teller: Teller | null;
  /** Sozinho, põe nos baús o que falta do básico. */
  give?(item: StockKind, count: number): void;
  /** O painel e a linha da entrega em curso. */
  panel(events: PanelEvents): { show(state: PanelState | null): void; dispose(): void };
  note(text: string | null): void;
  announce(text: string, seconds?: number): void;
  /** O balcão vai dar um mapa do tesouro a este jogador, ou desistiu de dar. */
  mapTaken?(coming: boolean): void;
}

export interface ShopsFrame {
  readonly own: Vessel;
  readonly target: Target | null;
  /** O que as mãos pedem aos postos. */
  readonly actions: ActionStates;
  /** Os pés, no mundo, ou `null` com a câmera fora do corpo. */
  readonly feet: Readonly<Vec3> | null;
  /** As mãos não têm item, posto nem trabalho. */
  readonly free: boolean;
  readonly dead: boolean;
  readonly t: number;
}

interface Open {
  readonly shop: Shop;
  readonly post: number;
  readonly at: Readonly<Vec3>;
  tab: number;
  row: number;
  /** A linha que já se tocou uma vez. */
  asked: string | null;
}

/**
 * Os balcões dos postos nas mãos deste jogador: vender segurando a tecla, e comprar num painel que não pausa o jogo.
 * Nada muda antes da resposta da API. Baixa-se com os vendedores, depois do começo.
 */
export class Shops {
  private readonly panel: ReturnType<ShopsPort['panel']>;
  private open: Open | null = null;
  /** O que se apertou com o painel aberto, até o quadro o levar. */
  private input: InputActions | null = null;
  private sideways = true;
  private tapped = false;
  /** Segurando para vender. */
  selling: HoldTask | null = null;
  private counter: Counter | null = null;
  private frame: ShopsFrame | null = null;
  /** O volume cuja venda ficou sem resposta. */
  private unsettled: string | null = null;
  /** A entrega no último quadro, para se saber o que os colegas venderam. */
  private known: string | null | undefined = undefined;
  private warned = false;
  private closed = false;

  constructor(private readonly port: ShopsPort) {
    this.panel = port.panel({
      tab: (index) => this.choose(index, 0),
      row: (index) => this.open && this.choose(this.open.tab, index),
      act: () => (this.tapped = true),
      close: () => this.leave(),
    });
    this.refresh();
  }

  get isOpen(): boolean {
    return this.open !== null;
  }

  /** Como fechar o painel aberto, ou `null`. */
  get front(): (() => void) | null {
    return this.open && (() => this.leave());
  }

  /** O posto aonde vai a entrega em curso, para a mesa do capitão. */
  get destination(): { readonly x: number; readonly z: number } | null {
    const { contract } = this.port.session;
    return (contract && HARBORS.find(({ id }) => id === contract.to)?.place) ?? null;
  }

  /** Antes de o corpo andar: com o painel aberto, as mãos são dele, e só se anda para a frente e para trás. */
  take(input: InputActions): InputActions {
    if (!this.open) return input;
    this.input = input;
    return { ...input, move: { x: 0, y: input.move.y }, actions: NO_ACTIONS, choice: NO_CHOICE };
  }

  update(frame: ShopsFrame): void {
    this.frame = frame;
    const { feet, dead, t } = frame;
    const { port, open } = this;
    this.watch();
    if (open) {
      const away = feet ? Math.hypot(feet.x - open.at.x, feet.z - open.at.z) : Infinity;
      if (dead || away > LEAVE_REACH || this.carried) this.leave();
      else this.browse(open);
    } else this.reach(frame);
    this.input = null;
    this.tapped = false;
    const { contract } = port.session;
    port.note(contract && contractLine(contract, t));
    if (!this.open) return this.panel.show(null);
    this.draw(this.open);
  }

  /** O aviso de quem está diante de um balcão. */
  prompt(target: Pick<Target, 'kind' | 'index'> | null): Prompt | null {
    const base = target && isShop(target.kind) ? { title: counterLabel(target.kind, target.index) } : null;
    if (!base || this.open) return null;
    const { teller } = this.port;
    const shop = target!.kind as Shop;
    const cargo = this.carried;
    if (cargo) {
      if (shop !== 'buyer' || !teller) return base;
      if (teller.busy) return { title: 'Vendendo…' };
      const { name, value, sells } = saleOffer(cargo, OUTPOSTS[target!.index].id, this.port.session.contract, this.frame?.t ?? 0);
      const title = value ? `${name} · ${value}` : name;
      return sells ? { title, interact: { label: 'Vender', hold: true } } : { title };
    }
    if (!teller && shop !== 'grocer') return { title: `${base.title} · ${SOLO_NOTE}` };
    return this.frame?.free ? { ...base, interact: { label: shop === 'buyer' ? 'Ver entregas e mapas' : 'Comprar', hold: false } } : base;
  }

  dispose(): void {
    this.leave();
    this.closed = true;
    this.port.note(null);
    this.panel.dispose();
  }

  private get carried() {
    const { all, me } = this.port.session.cargo;
    return carriedBy(all, me);
  }

  /** Com o painel fechado: abrir o balcão, ou segurar para vender. */
  private reach({ target, actions, free, dead, t }: ShopsFrame): void {
    const { port, carried } = this;
    const { teller } = port;
    const shop = !dead && isShop(target?.kind) ? target!.kind : null;
    const post = shop && OUTPOSTS[target!.index].id;
    const sells = shop === 'buyer' && carried && teller && !teller.busy && saleOffer(carried, post!, port.session.contract, t).sells;
    const { interact } = actions;
    const { task, done } = stepHold(this.selling, { target: sells ? { kind: 'buyer', index: target!.index, frame: target!.frame } : null, pressed: interact.pressed, held: interact.held, duration: SELL_TIME }, t);
    this.selling = task;
    if (done) void this.sell(carried!.id, target!.index);
    if (!shop || carried || !free || !interact.pressed || (!teller && shop !== 'grocer')) return;
    this.open = { shop, post: target!.index, at: target!.position, tab: 0, row: 0, asked: null };
    // O que já se segurava ao abrir não troca de categoria.
    this.sideways = true;
    this.refresh();
  }

  private async sell(object: string, index: number): Promise<void> {
    const teller = this.port.teller!;
    await this.ask(async () => {
      const post = OUTPOSTS[index].id;
      this.unsettled = object;
      const { gold } = await teller.sell(post, object);
      this.unsettled = null;
      this.pleased('buyer', index, gold > 0 ? `+${goldText(gold)}` : 'Vendido: a parte é de quem o recolheu');
    });
  }

  private browse(open: Open): void {
    const { input } = this;
    if (!input) return;
    const { move, choice, actions } = input;
    if (actions.interactAlt.pressed) return this.leave();
    const tabs = this.counter?.tabs ?? [];
    const aside = Math.abs(move.x);
    if (aside < TURN.off) this.sideways = false;
    else if (!this.sideways && aside > TURN.on && tabs.length > 1) {
      this.sideways = true;
      this.choose((open.tab + Math.sign(move.x) + tabs.length) % tabs.length, 0);
    }
    const last = (tabs[open.tab]?.rows.length ?? 1) - 1;
    if (choice.pick !== null && choice.pick <= last) this.choose(open.tab, choice.pick);
    else if (choice.scroll) this.choose(open.tab, Math.min(Math.max(open.row + choice.scroll, 0), last));
    if (actions.interact.pressed || this.tapped) this.act(open);
  }

  private choose(tab: number, row: number): void {
    if (this.open) Object.assign(this.open, { tab, row, asked: null });
  }

  /** O botão do rodapé. */
  private act(open: Open): void {
    const row = this.rowOf(open);
    const { teller } = this.port;
    if (teller && !teller.wallet) return this.refresh(true);
    if (!row?.deal || teller?.busy) return;
    if (row.confirm && open.asked !== row.id) return void (open.asked = row.id);
    open.asked = null;
    void this.close(row.deal, open);
  }

  /** Fecha o negócio da linha escolhida. */
  private async close(deal: Deal, { shop, post }: Open): Promise<void> {
    const { port } = this;
    const { teller } = port;
    if (!teller) return deal.kind === 'supply' ? port.give?.(deal.item, deal.count) : undefined;
    const { id } = OUTPOSTS[post];
    await this.ask(async () => {
      if (deal.kind === 'accept') {
        const { mission } = await teller.accept(id, deal.to);
        this.leave();
        this.pleased(shop, post, `${mission.crates.length} caixotes no cais, para ${harborName(mission.to)}`);
      } else if (deal.kind === 'map') {
        // Antes do pedido: o mapa pode chegar pela rede antes da resposta.
        port.mapTaken?.(true);
        await teller.takeMap(id).catch((error: unknown) => {
          port.mapTaken?.(false);
          throw error;
        });
        // Quem fala aqui é o aviso do mapa, e não o vendedor.
        this.leave();
      } else if (deal.kind === 'abandon') {
        await teller.abandon(deal.mission);
        port.announce(deal.map ? 'Mapa devolvido' : 'Entrega abandonada');
      } else {
        const first = teller.wallet!.owned.length === 0;
        if (deal.kind === 'supply') await teller.supply(id, deal.item, deal.count);
        else {
          if (deal.buy) await teller.buyLook(deal.buy);
          await teller.wear(deal.wear);
        }
        this.pleased(shop, post, null);
        if (deal.kind === 'look' && deal.buy && first) this.warn(0);
      }
    });
  }

  /** O ouro que a API confirmou, ou `null` sem carteira. */
  get gold(): number | null {
    return this.port.teller?.wallet?.gold ?? null;
  }

  private async ask(work: () => Promise<void>): Promise<void> {
    try {
      await work();
    } catch (error) {
      if (!this.closed) this.port.announce(refusalText(error), 4);
    }
  }

  /** O vendedor agradece. */
  private pleased(shop: Shop, post: number, news: string | null): void {
    const t = this.frame?.t ?? 0;
    this.port.vendors?.sold(shop, post, t);
    if (!this.closed) this.port.announce(news ? `${news}\n${spoken(shop, 'sell', post, t)}` : spoken(shop, 'sell', post, t), 4);
    this.warn(ANONYMOUS_GOLD);
  }

  /** Lembra uma vez, a quem joga sem conta, que o ouro pode se perder. */
  private warn(from: number): void {
    const { teller } = this.port;
    if (this.warned || this.closed || !teller?.wallet || !teller.bank.anonymous || teller.wallet.gold < from) return;
    this.warned = true;
    setTimeout(() => !this.closed && this.port.announce(ANONYMOUS, 7), 4200);
  }

  /** O que muda sem este jogador pedir: um colega vendeu, ou a venda sem resposta tinha valido. */
  private watch(): void {
    const { session, teller } = this.port;
    if (!teller) return;
    const { contract } = session;
    const now = contract && `${contract.id} ${contract.crates.join()}`;
    const changed = this.known !== undefined && now !== this.known && this.known !== null;
    this.known = now;
    const gone = this.unsettled !== null && !teller.busy && !session.cargo.all.some(({ id }) => id === this.unsettled);
    if (gone) this.unsettled = null;
    if ((changed || gone) && !teller.busy) this.refresh();
  }

  /** Relê a carteira. `loud`: foi quem joga que pediu. */
  private refresh(loud = false): void {
    const { teller, announce } = this.port;
    teller?.refresh().then((gained) => {
      if (this.closed) return;
      if (gained > 0) announce(`Venda paga: +${goldText(gained)}`, 4);
      this.warn(ANONYMOUS_GOLD);
    }, (error: unknown) => {
      if (loud && !this.closed) announce(refusalText(error), 4);
    });
  }

  private leave(): void {
    this.open = this.counter = null;
    if (this.frame) this.frame.own.trying = null;
  }

  private rowOf({ tab, row }: Open): Row | null {
    return this.counter?.tabs[tab]?.rows[row] ?? null;
  }

  private draw(open: Open): void {
    const { port, frame } = this;
    const { own, t } = frame!;
    const { teller, session } = port;
    const wallet = teller ? teller.wallet : 'free';
    const { shop, post } = open;
    this.counter = shop === 'buyer' ? buyerCounter(OUTPOSTS[post].id, session.contract, own.config, t, session.treasures?.[session.slot!] ?? null) : shop === 'grocer' ? grocerCounter(own.gear.stock, own.config.stores, wallet) : dyerCounter(teller?.wallet ?? null, own.livery ?? null);
    const { tabs, note } = this.counter;
    open.row = Math.min(open.row, tabs[open.tab].rows.length - 1);
    const row = this.rowOf(open);
    own.trying = row?.trying ?? null;
    const waiting = teller && !teller.wallet;
    this.panel.show({
      title: counterLabel(shop, post),
      gold: teller?.wallet ? goldText(teller.wallet.gold) : '',
      tabs, tab: open.tab, row: open.row, note: tabs[open.tab].note ?? note,
      action: teller?.busy ? 'Esperando a resposta…' : waiting ? 'Tentar de novo' : open.asked === row?.id && row?.confirm ? row.confirm : (row?.action ?? ''),
      ready: !teller?.busy && (waiting || Boolean(row?.deal)),
    });
  }
}
