import type { CrewReply, ProfileReply } from '../net/api';
import type { ApiClient } from '../net/api-client';
import { CallError, OFFLINE } from '../net/call-error';
import { captainOf } from '../net/captaincy';
import type { EntryError } from '../net/live-session';
import { CREW_SIZE, NICKNAME_PATTERN, type ShipId } from '../net/names';
import type { Crew } from '../net/schema';
import type { EndReason, Session, SessionEvent } from '../net/session';
import { LostError, type Transport } from '../net/transport';
import type { Dock, DockEnd, DockState } from './dock';
import { codeFrom } from './invite';
import type { Network } from './network';
import type { GamePort } from './port';
import type { Choice } from './progress';

/** Um botão de uma tela de aviso. */
export type Way = 'retry' | 'reload' | 'solo' | 'entry' | 'return';
export interface Trouble {
  readonly title: string;
  readonly text: string;
  readonly ways: readonly Way[];
  /** Hora do aparelho em que `retry` passa a valer. */
  readonly retryAt?: number;
}
export type Screen =
  | { readonly kind: 'entry'; readonly error?: string }
  | { readonly kind: 'ship'; readonly ship: ShipId; readonly error?: string }
  | { readonly kind: 'code'; readonly typed: string; readonly error?: string }
  | { readonly kind: 'nickname'; readonly typed?: string; readonly error?: string }
  | { readonly kind: 'account'; readonly ready: boolean; readonly typed?: string; readonly error?: string; readonly done?: string }
  | { readonly kind: 'choice'; readonly choice: Choice; readonly error?: string }
  | { readonly kind: 'erase'; readonly error?: string }
  | { readonly kind: 'working'; readonly text: string }
  | { readonly kind: 'dock'; readonly dock: DockState; readonly busy: boolean; readonly error?: string }
  | { readonly kind: 'trouble'; readonly trouble: Trouble }
  | { readonly kind: 'sea'; readonly open: boolean; readonly busy: boolean; readonly error?: string }
  | { readonly kind: 'solo' };

/** Quem sou eu, para o canto da entrada: lembrado neste navegador, para não baixar nada só para dizê-lo. */
export interface Shelf {
  nickname: string | null;
}
/** O convite no endereço da página. */
export interface Address {
  code: string | null;
}
export interface LobbyOptions {
  readonly port: GamePort;
  /** Baixa o que o jogo em rede usa, ou `null` se ele não está disponível aqui. */
  readonly load: (() => Promise<Network>) | null;
  readonly shelf: Shelf;
  readonly address: Address;
  /** Nome desta aba, diferente do de qualquer outra. */
  readonly connection: string;
  onChange(): void;
}

/** Espera antes de deixar tentar de novo com o mar cheio, em segundos: cresce a cada vez. */
const WAITS = [10, 20, 40, 60] as const;
/** Quanto se espera por uma conexão, em milissegundos. Recusada, ela nunca chega. */
const DIAL_TIME = 15_000;
const ENTER_TIME = 25_000;

export const BAD_NICKNAME = 'Use de 3 a 16 letras, números, espaços, - ou _.';
const BAD_CODE = 'O código tem 6 letras e números. Confira com quem o enviou.';
const UNAVAILABLE: Trouble = { title: 'Só dá para ir sozinho', text: 'Esta cópia do jogo não está ligada a um servidor. O modo sozinho funciona sem ele.', ways: ['solo', 'entry'] };
const GONE: Trouble = { title: 'A tripulação se desfez', text: 'O seu lugar nela não existe mais. Crie outra ou entre com um código novo.', ways: ['entry', 'solo'] };

/** Por que se saiu do cais ou do mar sem pedir. */
const ENDS: Readonly<Partial<Record<DockEnd | EndReason, Trouble>>> = {
  gone: GONE,
  elsewhere: { title: 'Jogo aberto em outro lugar', text: 'Esta conta entrou por outra aba ou outro aparelho, e só um vale por vez.', ways: ['return', 'solo'] },
  idle: { title: 'Você ficou muito tempo parado', text: 'Saímos depois de 15 minutos sem comandos, para dar lugar a outros. O seu fica guardado por 10 minutos.', ways: ['return', 'entry'] },
  hidden: { title: 'A aba ficou escondida', text: 'Saímos depois de 5 minutos, para dar lugar a outros. O seu fica guardado por 10 minutos.', ways: ['return', 'entry'] },
  outdated: { title: 'Há uma versão nova do jogo', text: 'Recarregue a página para continuar. O seu lugar na tripulação fica guardado. Se já recarregou, espere a tripulação fazer o mesmo.', ways: ['reload', 'solo'] },
};

type Left = Extract<SessionEvent, { nickname: string }>;
const NEWS: Readonly<Record<Left['kind'], string>> = { joined: 'subiu a bordo', left: 'deixou a tripulação', dropped: 'perdeu a conexão', returned: 'voltou' };

/** A entrada, o cais e a ida ao mar: o que se mostra e o que cada botão faz, sem DOM nem Firebase. */
export class Lobby {
  screen: Screen = { kind: 'entry' };
  profile: ProfileReply | null = null;
  /** A tripulação da viagem, enquanto se está nela. */
  crew: Crew | null = null;
  session: Session | null = null;
  /** O jogo em rede, com a conta já aberta. */
  private network: Network | null = null;
  private dock: Dock | null = null;
  /** A tripulação em que se está: identidade e código. */
  private berth: { readonly id: string; readonly code: string } | null = null;
  /** Muda a cada tela pedida: o que uma espera abandonada trouxer já não vale. */
  private turn = 0;
  private retry: (() => void) | null = null;
  /** Vezes seguidas em que o mar estava cheio. */
  private full = 0;

  constructor(private readonly options: LobbyOptions) {}

  get available(): boolean {
    return this.options.load !== null;
  }
  get nickname(): string | null {
    return this.profile?.nickname ?? this.options.shelf.nickname;
  }
  get google(): string | null {
    try {
      return this.network?.accounts.google ?? null;
    } catch {
      return null;
    }
  }

  /** Abre a entrada, ou vai direto à tripulação do convite. */
  start(): void {
    const { code } = this.options.address;
    if (code === null) return this.show({ kind: 'entry' });
    const valid = codeFrom(code);
    if (valid && this.available) return this.join(valid);
    if (!this.available) return this.show({ kind: 'trouble', trouble: UNAVAILABLE });
    this.options.address.code = null;
    this.show({ kind: 'code', typed: code, error: BAD_CODE });
  }

  // Entrada.

  entry(): void {
    this.leaveScreen();
    this.berth = null;
    this.options.address.code = null;
    this.show({ kind: 'entry' });
  }

  solo(): void {
    this.leaveScreen();
    this.options.address.code = null;
    this.show({ kind: 'solo' });
  }

  chooseShip(): void {
    this.named(() => {
      const ship = this.profile?.lastShip ?? 'sloop';
      this.options.port.preview(ship);
      this.show({ kind: 'ship', ship });
    });
  }

  pickShip(ship: ShipId): void {
    if (this.screen.kind !== 'ship') return;
    this.options.port.preview(ship);
    this.show({ kind: 'ship', ship });
  }

  create(ship: ShipId): void {
    this.attempt('Reunindo a tripulação…', (api) => api.create(ship), (reply) => this.enter(reply), (error) => this.show({ kind: 'ship', ship, error }));
  }

  askCode(): void {
    this.leaveScreen();
    this.show({ kind: 'code', typed: '' });
  }

  /** `text`: o código ou o link inteiro. */
  join(text: string): void {
    const code = codeFrom(text);
    if (!code) return this.show({ kind: 'code', typed: text, error: BAD_CODE });
    this.named(() => this.attempt('Procurando a tripulação…', (api) => api.join(code), (reply) => this.enter(reply), (error) => {
      this.options.address.code = null;
      this.show({ kind: 'code', typed: code, error });
    }));
  }

  // Conta.

  openAccount(): void {
    this.signedIn(() => this.showAccount());
  }

  private showAccount(told: { readonly typed?: string; readonly error?: string; readonly done?: string } = {}): void {
    this.show({ kind: 'account', ready: this.google !== null, ...told });
    if (this.google !== null) return;
    const { turn } = this;
    this.network!.accounts.prepareGoogle().then(() => {
      if (turn === this.turn && this.screen.kind === 'account') this.replace({ ...this.screen, ready: true });
    }, (error: unknown) => {
      if (turn === this.turn && this.screen.kind === 'account') this.replace({ ...this.screen, error: messageOf(error) });
    });
  }

  rename(raw: string): void {
    const nickname = raw.normalize('NFC').replace(/ +/g, ' ').trim();
    const { retry } = this;
    const asked = this.screen.kind === 'nickname';
    const back = (error: string): void => {
      if (!asked) return this.showAccount({ typed: nickname, error });
      this.show({ kind: 'nickname', typed: nickname, error });
      this.retry = retry;
    };
    if (!NICKNAME_PATTERN.test(nickname)) return back(BAD_NICKNAME);
    this.attempt('Anotando o apelido…', (api) => api.rename(nickname), (profile) => {
      this.remember(profile);
      if (asked && retry) return retry();
      this.showAccount({ done: 'Apelido guardado.' });
    }, back);
  }

  /** Chame direto do toque: o navegador só abre a janela assim. */
  link(): void {
    const { network } = this;
    if (!network) return;
    this.follow('Esperando a janela do Google…', () => network.linkGoogle(network.accounts, network.api), async (result) => {
      if (typeof result === 'object') return this.show({ kind: 'choice', choice: result });
      if (result === 'switched') await this.reload();
      this.showAccount(result === 'cancelled' ? {} : result === 'blocked' ? { error: 'O navegador bloqueou a janela do Google. Libere as janelas deste site e tente de novo.' } : { done: result === 'linked' ? 'Google vinculado. O seu progresso está guardado nele.' : 'Você voltou ao progresso guardado no Google.' });
    }, (error) => this.showAccount({ error }));
  }

  keep(which: 'mine' | 'theirs'): void {
    if (this.screen.kind !== 'choice') return;
    const { choice } = this.screen;
    this.follow('Guardando a sua escolha…', () => (which === 'mine' ? choice.keepMine() : choice.keepTheirs()), async () => {
      await this.reload();
      this.showAccount({ done: 'Google vinculado, com o progresso que você escolheu.' });
    }, (error) => this.show({ kind: 'choice', choice, error }));
  }

  dismissChoice(): void {
    if (this.screen.kind === 'choice') this.screen.choice.dismiss();
    this.showAccount();
  }

  askErase(): void {
    this.show({ kind: 'erase' });
  }

  erase(): void {
    this.attempt('Apagando a conta…', async (api) => {
      await api.removeAccount();
      await this.network!.accounts.forget();
    }, () => {
      this.network = null;
      this.remember(null);
      this.entry();
    }, (error) => this.show({ kind: 'erase', error }));
  }

  // Cais.

  changeShip(ship: ShipId): void {
    this.command((api, code) => api.changeShip(code, ship));
  }

  sail(): void {
    // Quem escuta a tripulação vê o navio no mar, também quem mandou zarpar.
    this.command((api, code) => api.sail(code));
  }

  /** Deixa a tripulação, no cais ou no mar. O lugar volta a ser de quem chegar. */
  leave(): void {
    const { network, berth } = this;
    this.leaveScreen();
    this.berth = null;
    this.options.address.code = null;
    if (!network || !berth) return this.show({ kind: 'entry' });
    // Sem resposta, o lugar se libera sozinho em 10 min.
    this.follow('Saindo da tripulação…', () => network.api.leave(berth.code).catch(() => undefined), () => this.show({ kind: 'entry' }), () => this.show({ kind: 'entry' }));
  }

  // Mar.

  toggleMenu(open = this.screen.kind === 'sea' && !this.screen.open): void {
    if (this.screen.kind !== 'sea') return;
    this.options.port.pause(open);
    this.replace({ kind: 'sea', open, busy: false });
  }

  /** Se a volta ao cais é com este jogador. */
  get captain(): boolean {
    const { crew, session, network } = this;
    if (!crew || !session || !network) return false;
    const { uid } = network.accounts;
    // Sem a hora da queda: a API confere os 30 s.
    const here = new Set(session.mates.filter(({ crewmate, present }) => crewmate && present).map(({ nickname }) => nickname));
    return captainOf(crew, ({ nickname }) => (here.has(nickname) ? null : 0), uid, this.options.port.deviceNow()) === uid;
  }

  /** O capitão encerra a viagem. A sessão de todos acaba sozinha, e cada um volta ao cais. */
  dockShip(): void {
    this.command((api, code) => api.dock(code));
  }

  // Avisos.

  take(way: Way): void {
    const { retry, berth } = this;
    if (way === 'solo') return this.solo();
    if (way === 'retry' && retry) return retry();
    if (way === 'return' && berth) return this.join(berth.code);
    this.entry();
  }

  /** A cada segundo. */
  tick(): void {
    this.dock?.update();
    // A contagem de `retryAt` e a lista de bordo mudam com o tempo.
    if (this.screen.kind === 'trouble' || this.screen.kind === 'sea') this.options.onChange();
  }
  touch(): void {
    this.dock?.touch();
  }
  hide(hidden: boolean): void {
    this.dock?.hide(hidden);
  }

  // Por dentro.

  private show(screen: Screen): void {
    this.turn++;
    this.replace(screen);
    this.options.port.pause(screen.kind !== 'solo' && !(screen.kind === 'sea' && !screen.open));
  }

  private replace(screen: Screen): void {
    this.screen = screen;
    this.options.onChange();
  }

  /** Larga o que a tela de agora mantinha aberto. */
  private leaveScreen(): void {
    this.turn++;
    this.retry = null;
    this.dock?.close();
    this.dock = null;
    const { session } = this;
    this.session = null;
    this.crew = null;
    if (!session) return;
    session.close();
    this.options.port.ashore();
  }

  private remember(profile: ProfileReply | null): void {
    this.profile = profile;
    this.options.shelf.nickname = profile?.nickname ?? null;
  }
  private async reload(): Promise<void> {
    this.remember(await this.network!.api.profile());
  }

  /** Espera por `work` com uma tela de espera. Se quem joga sair dela, o resultado se ignora. */
  private follow<T>(text: string, work: () => Promise<T>, done: (value: T) => void | Promise<void>, failed: (error: string) => void, retry: (() => void) | null = null): void {
    this.show({ kind: 'working', text });
    this.retry = retry;
    const { turn } = this;
    work().then(async (value) => {
      if (turn !== this.turn) return;
      this.full = 0;
      await done(value);
    }).catch((error: unknown) => {
      if (turn !== this.turn) return;
      const trouble = this.troubleOf(error);
      if (trouble) this.show({ kind: 'trouble', trouble });
      else failed(messageOf(error));
    });
  }

  /** Um pedido à API, com a conta aberta. O que ela recusa por causa do mar ou da versão tem tela própria. */
  private attempt<T>(text: string, ask: (api: ApiClient) => Promise<T>, done: (value: T) => void, failed: (error: string) => void): void {
    this.follow(text, () => this.open().then(ask), done, failed, () => this.attempt(text, ask, done, failed));
  }

  /** Baixa o SDK e entra na conta, na primeira vez. */
  private async open(): Promise<ApiClient> {
    if (!this.network) {
      const network = await this.options.load!().catch(() => {
        throw new CallError('offline', OFFLINE);
      });
      await network.accounts.signIn();
      this.remember(await network.api.profile());
      this.network = network;
    }
    return this.network.api;
  }

  private signedIn(next: () => void): void {
    if (!this.available) return this.show({ kind: 'trouble', trouble: UNAVAILABLE });
    if (this.network) return next();
    this.attempt('Abrindo a sua conta…', async () => undefined, next, (text) => this.show({ kind: 'trouble', trouble: { title: 'Não deu para entrar', text, ways: ['retry', 'solo', 'entry'] } }));
  }

  /** Com conta e apelido: sem um, a tela que o pede leva depois a `next`. */
  private named(next: () => void): void {
    this.signedIn(() => {
      if (this.profile?.nickname) return next();
      this.show({ kind: 'nickname' });
      this.retry = next;
    });
  }

  private troubleOf(error: unknown): Trouble | null {
    if (!(error instanceof CallError)) return null;
    const { code, retryAfter } = error;
    if (code === 'sea-full') {
      const wait = Math.max(WAITS[Math.min(this.full++, WAITS.length - 1)], retryAfter ?? 0);
      return { title: 'O mar está cheio agora', text: 'Não cabe mais ninguém por enquanto. Espere um pouco e tente de novo, ou vá sozinho.', ways: ['retry', 'solo', 'entry'], retryAt: this.options.port.deviceNow() + wait * 1000 };
    }
    if (code === 'sea-closed') return { title: 'O mar fechou até o mês que vem', text: 'O jogo em rede usou tudo o que podia neste mês. O modo sozinho continua aberto.', ways: ['solo', 'entry'] };
    if (code === 'outdated') return ENDS.outdated!;
    if (code === 'signed-out') this.network = null;
    return null;
  }

  // Do cais ao mar.

  private enter(reply: CrewReply): void {
    const { port, address } = this.options;
    this.berth = { id: reply.crew, code: reply.code };
    address.code = reply.code;
    port.preview(reply.ship);
    // Os outros jogadores se baixam e se montam durante a espera. O que falhar aqui se tenta de novo ao zarpar.
    port.prepare().catch(() => undefined);
    if (reply.sailing) this.board(reply.crew);
    else this.moor(reply.crew);
  }

  /** Uma conexão de pé. A que não chega foi recusada: o mar está cheio. */
  private async dial(): Promise<Transport> {
    const link = await this.network!.accounts.connect();
    await within(DIAL_TIME, new Promise<void>((resolve) => {
      if (link.status === 'online') return resolve();
      link.onStatus((status) => status === 'online' && resolve());
    }), () => {
      link.close();
      return globalThis.navigator?.onLine === false ? new CallError('offline', OFFLINE) : new CallError('sea-full', '');
    });
    return link;
  }

  private moor(id: string): void {
    this.follow('Chegando ao cais…', () => this.openDock(id), (dock) => {
      if (this.dock !== dock || !dock.state) return;
      this.show({ kind: 'dock', dock: dock.state, busy: false });
    }, (error) => this.stranded(error), () => this.moor(id));
  }

  private async openDock(id: string): Promise<Dock> {
    const { turn } = this;
    const { port, connection } = this.options;
    const { accounts: { uid }, Dock } = this.network!;
    const transport = await this.dial();
    const dock: Dock = new Dock({
      transport, crew: id, uid, connection, deviceNow: () => port.deviceNow(),
      onChange: (state) => {
        if (this.dock !== dock) return;
        if (this.berth) this.berth = { id, code: state.code };
        this.options.address.code = state.code;
        if (this.screen.kind !== 'dock') return;
        if (this.screen.dock.ship !== state.ship) port.preview(state.ship);
        this.replace({ ...this.screen, dock: state });
      },
      onEnd: (reason) => {
        if (this.dock !== dock) return;
        this.dock = null;
        if (reason === 'sailing') this.board(id);
        else this.ended(reason);
      },
    });
    // Quem desistiu durante a espera não deixa a conexão aberta.
    if (turn !== this.turn) dock.close();
    else this.dock = dock;
    await within(ENTER_TIME, dock.open(), () => {
      dock.close();
      return new CallError('offline', OFFLINE);
    });
    return dock;
  }

  /** Abre a sessão do mapa e a entrega ao jogo. */
  private board(id: string): void {
    this.follow('Içando as velas…', () => this.openMap(id), ({ session, crew }) => {
      this.session = session;
      this.crew = crew;
      const { api } = this.network!;
      const anonymous = (): boolean => this.google === null;
      this.options.port.board(session, {
        profile: () => api.profile(), accept: (it) => api.accept(it), abandon: (map, mission) => api.abandon(map, mission),
        sell: (it) => api.sell(it), buy: (it) => api.buy(it), wear: (it) => api.wear(it),
        get anonymous() {
          return anonymous();
        },
      });
      session.onEvent((event) => this.hear(event, session));
      this.show({ kind: 'sea', open: false, busy: false });
    }, (error) => this.stranded(error), () => this.board(id));
  }

  private async openMap(id: string): Promise<{ readonly session: Session; readonly crew: Crew | null }> {
    const { port, connection } = this.options;
    const node = this.network!.crewNode(id);
    const { turn } = this;
    await port.prepare().catch(() => Promise.reject(new LostError('Sem os outros jogadores')));
    const transport = await this.dial();
    const crew = node.read(await transport.read(node.path));
    if (!crew?.sailing) {
      transport.close();
      if (crew) return this.divert(() => this.moor(id));
      return this.divert(() => this.ended('gone'));
    }
    try {
      const session = await within(ENTER_TIME, this.network!.openSession({ transport, map: crew.sailing.map, uid: this.network!.accounts.uid, connection, deviceNow: () => port.deviceNow(), modelOf: (ship) => port.modelOf(ship), seabed: port.seabed }), () => {
        transport.close();
        return new LostError('Sem resposta');
      });
      if (turn !== this.turn) session.close();
      else transport.watch(node.path, (raw) => (this.crew = node.read(raw) ?? this.crew));
      return { session, crew };
    } catch (error) {
      if ((error as Partial<EntryError>).reason === 'outdated') throw new CallError('outdated', '');
      throw error;
    }
  }

  /** Muda de rumo no meio de uma espera, que não termina mais. */
  private divert(go: () => void): Promise<never> {
    go();
    return new Promise(() => {});
  }

  private hear(event: SessionEvent, session: Session): void {
    if (session !== this.session) return;
    if (event.kind === 'ended') {
      const { berth } = this;
      this.session = null;
      this.crew = null;
      this.options.port.ashore();
      // O navio voltou ao cais, ou o lugar venceu: a tripulação diz qual.
      if ((event.reason === 'docked' || event.reason === 'expired') && berth) return this.moor(berth.id);
      return this.ended(event.reason);
    }
    if (event.kind === 'idle') this.options.port.announce('Ainda está aí? Mexa-se, ou o jogo sai em 1 minuto');
    else if ('nickname' in event && session.mates.some(({ seat, crewmate }) => seat === event.seat && crewmate)) this.options.port.announce(`${event.nickname} ${NEWS[event.kind]}`);
    this.options.onChange();
  }

  private ended(reason: DockEnd | EndReason): void {
    this.dock = null;
    this.retry = null;
    this.show({ kind: 'trouble', trouble: ENDS[reason] ?? GONE });
  }

  /** Não se chegou ao cais nem ao mar: a tripulação continua lá. */
  private stranded(text: string): void {
    this.dock?.close();
    this.dock = null;
    this.show({ kind: 'trouble', trouble: { title: 'Não deu para chegar', text, ways: ['return', 'entry'] } });
  }

  /** Um pedido do capitão, sem sair da tela. O resultado chega por quem escuta a tripulação. */
  private command(ask: (api: ApiClient, code: string) => Promise<unknown>): void {
    const { network, berth, screen } = this;
    if (!network || !berth || (screen.kind !== 'dock' && screen.kind !== 'sea') || screen.busy) return;
    this.dock?.touch();
    this.replace({ ...screen, busy: true, error: undefined });
    const settle = (change: { readonly error?: string }): void => {
      if (this.screen.kind === screen.kind) this.replace({ ...this.screen, busy: false, ...change } as Screen);
    };
    ask(network.api, berth.code).then(() => settle({}), (error: unknown) => {
      if (this.screen.kind !== screen.kind) return;
      const trouble = this.troubleOf(error);
      // No cais, o mar cheio não desfaz a espera.
      settle({ error: trouble ? `${trouble.title}. ${trouble.text}` : messageOf(error) });
    });
  }
}

const messageOf = (error: unknown): string => {
  if (error instanceof CallError) return error.message;
  if (error instanceof LostError) return OFFLINE;
  console.error(error);
  return 'Algo deu errado. Tente de novo ou recarregue a página.';
};

function within<T>(ms: number, work: Promise<T>, late: () => Error): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(late()), ms);
    work.then(resolve, reject).finally(() => clearTimeout(timer));
  });
}

export const fits = (dock: DockState, ship: ShipId): boolean => dock.mates.length <= CREW_SIZE[ship];
