import type { Chart } from '../controls/chart-table';
import type { ShipControls } from '../controls/ship-controls';
import type { Voyage } from '../controls/voyage';
import type { Gear } from '../items/crew';
import type { ChestKind, Item, ItemKind } from '../items/items';
import type { Body } from '../player/frames';
import type { Vitals } from '../player/vitals';
import type { LitAt } from '../world/lighthouse';
import type { Sample, ShipSlot } from './position';
import type { Hand, Lease, Post, ShipId, ShotReport, VitalsReport } from './schema';
import type { Unsubscribe } from './transport';

/**
 * A sessão: o que o jogo sabe dos navios e das pessoas, e o que pode pedir. `main.ts` só conhece esta interface.
 * Sozinho, é a mesma sessão com o transporte local, um jogador e nenhuma conexão.
 *
 * Ler nunca espera: vale o que já chegou. Pedir devolve uma promessa só quando pode haver disputa.
 */

/** `ended`: acabou de vez; o motivo vem no evento. */
export type SessionStatus = 'alone' | 'online' | 'reconnecting' | 'ended';
/** Por que uma sessão acaba. */
export type EndReason = 'left' | 'docked' | 'idle' | 'hidden' | 'elsewhere' | 'expired' | 'outdated';

/** Um navio do mapa. O que está longe demais para se escutar fica com o último valor, ou com o de um navio novo. */
export interface ShipState {
  readonly slot: ShipSlot;
  readonly ship: ShipId;
  /** Se é o da tripulação do jogador. */
  readonly own: boolean;
  readonly voyage: Voyage;
  readonly controls: ShipControls;
  readonly gear: Gear;
  readonly chart: Chart;
  /** Quem assumiu cada posto. */
  readonly posts: Readonly<Partial<Record<Post, number>>>;
  /** Só do próprio navio. */
  readonly lease: Lease | null;
}

/** Outra pessoa do mapa. */
export interface MateState {
  readonly seat: number;
  readonly nickname: string;
  readonly ship: ShipSlot;
  readonly crewmate: boolean;
  readonly present: boolean;
  /** Onde se desenha agora, já interpolado, ou `null` se está longe demais para se saber. */
  readonly place: Sample | null;
  readonly hands: Hand | null;
  readonly item: Item | null;
  readonly vitals: VitalsReport | null;
}

/** Pedidos sobre baús, fogão, canhões e luminárias do próprio navio. Cada um é uma transação. */
export type GearOrder =
  | { readonly kind: 'take'; readonly item: ItemKind }
  | { readonly kind: 'takeCooked'; readonly index: number }
  | { readonly kind: 'store'; readonly item: Item; readonly chest: ChestKind }
  | { readonly kind: 'cook'; readonly item: Item }
  | { readonly kind: 'takeRoast' }
  | { readonly kind: 'load'; readonly gun: number; readonly item: Item }
  | { readonly kind: 'light'; readonly gun: number }
  | { readonly kind: 'lamp'; readonly lamp: number };

/**
 * O que veio para a mão, ou por que não deu. `gone`: outro pegou antes; `busy`: o destino foi ocupado; `lost`: a rede
 * caiu no meio. Em `busy`, o item volta à mão; em `lost`, ele se perde, e nunca se duplica.
 */
export type GearReply = { readonly done: true; readonly item: Item | null } | { readonly done: false; readonly reason: 'gone' | 'busy' | 'lost' };

/** O que aconteceu e se mostra uma vez. */
export type SessionEvent =
  | { readonly kind: 'shot'; readonly id: string; readonly seat: number; readonly shot: ShotReport }
  | { readonly kind: 'joined' | 'left' | 'dropped' | 'returned'; readonly seat: number; readonly nickname: string }
  /** `by`: quem o derrubou, se alguém. */
  | { readonly kind: 'died'; readonly seat: number; readonly death: NonNullable<VitalsReport['death']> }
  | { readonly kind: 'status'; readonly status: SessionStatus }
  /** A conexão vai se encerrar em `seconds` se ninguém fizer nada. */
  | { readonly kind: 'idle'; readonly seconds: number }
  | { readonly kind: 'ended'; readonly reason: EndReason };

/** O estado do próprio corpo, a cada quadro. A sessão decide o que e quando enviar. */
export interface SelfReport {
  readonly body: Body;
  /** Navio do espaço `body.frame`, ou `null` no mundo. */
  readonly ship: ShipSlot | null;
  readonly vitals: Vitals;
  /** Lugar de quem causou a morte, se houve uma. */
  readonly killedBy: number | null;
  readonly item: Item | null;
}

export interface Session {
  readonly status: SessionStatus;
  readonly seat: number;
  readonly slot: ShipSlot;
  /** Correção do relógio do mar, em milissegundos: vai para `SeaClock.offsetMs`. */
  readonly clockOffset: number;
  /** Se este jogador é o responsável pelo navio agora: só então os encalhes e os pavios dele são daqui. */
  readonly responsible: boolean;

  /** Leva a sessão até `t`, no relógio do mar: rota, mãos, concessão, interpolação e envios. */
  update(t: number, self: SelfReport): void;
  readonly ships: readonly ShipState[];
  readonly mates: readonly MateState[];
  readonly lighthouse: LitAt;
  onEvent(listener: (event: SessionEvent) => void): Unsubscribe;

  /** Começa a puxar ou girar, ou larga com `null`. O efeito aparece na hora. */
  work(hand: Hand | null): void;
  dropAnchor(): void;
  /** Assume um posto: falso se já é de alguém. */
  takePost(post: Post): Promise<boolean>;
  leavePost(post: Post): void;
  order(order: GearOrder): Promise<GearReply>;
  /** Move a mira do canhão assumido. */
  aim(gun: number, yaw: -1 | 0 | 1, pitch: -1 | 0 | 1): void;
  /** Muda a vista da mesa assumida. */
  moveChart(view: Chart['view']): void;
  toggleMarker(view: NonNullable<Chart['view']>): Promise<'placed' | 'removed' | 'full' | 'lost'>;
  /** Publica um arremesso e devolve o que todos vão ver, com a identidade: é esse que voa aqui. */
  throwItem(shot: Omit<ShotReport, 'seq'>): { readonly id: string; readonly shot: ShotReport };
  /** Falso se já estava aceso. */
  lightBeacon(): Promise<boolean>;
  /** Encerra. O lugar no navio continua guardado. */
  close(): void;
}
