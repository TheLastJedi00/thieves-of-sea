import type { Chart } from '../controls/chart-table';
import type { Grounding } from '../controls/grounding';
import type { ShipControls } from '../controls/ship-controls';
import type { Voyage } from '../controls/voyage';
import type { ShipDamage } from '../damage/damage';
import type { Gear } from '../items/crew';
import type { Ammo, Item } from '../items/items';
import type { GearOrder, GearReply } from '../items/orders';
import type { Body } from '../player/frames';
import type { Vitals } from '../player/vitals';
import type { LitAt } from '../world/lighthouse';
import type { CargoDesk } from '../cargo/desk';
import type { CargoKeeper } from './cargo-keeper';
import type { Salvage } from './salvage-keeper';
import type { BlowOf } from './damage-keeper';
import type { Sample, ShipSlot } from './position';
import type { ActiveContract, ActiveTreasure, Hand, Lease, Post, ShipId, ShotReport, VitalsReport } from './schema';
import type { TrafficReport } from './traffic';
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
  /** Furos, água, mastros e timão, ou `null` num navio que nunca sofreu nada. O mesmo objeto enquanto nada muda. */
  readonly damage: ShipDamage | null;
  /** Só do próprio navio. */
  readonly lease: Lease | null;
  /** A aparência, no texto de `economy/livery.ts`. Sem ela, o navio tem as cores de graça. */
  readonly livery?: string | null;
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
  /** A roupa, de 1 a 6. Sem ela, ou com 0, a camisa da tripulação. */
  readonly outfit?: number;
}

/** O que aconteceu e se mostra uma vez. */
export type SessionEvent =
  | { readonly kind: 'shot'; readonly id: string; readonly seat: number; readonly shot: ShotReport }
  /** A bomba acesa explodiu dentro do canhão, sem tiro. */
  | { readonly kind: 'burst'; readonly slot: ShipSlot; readonly gun: number; readonly t: number; readonly ammo: Ammo }
  /** O próprio navio tocou o fundo. Só o responsável o vê. */
  | { readonly kind: 'grounding'; readonly shock: Grounding }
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

/** O que havia de quem volta: cada parte é nula se não há. Quem estava a bordo reaparece em `place`. */
export interface Resumed {
  readonly place: Sample | null;
  readonly item: Item | null;
  readonly vitals: Vitals | null;
}

/** O que a tripulação faz ao dano do navio dela. Só o responsável o grava, mas todos dizem o que viram e o que fizeram. */
export interface DamageOffice {
  /** Algo atingiu o navio em `t`: todos os que o viram o dizem, e ele conta uma vez só. */
  hurt(t: number, blowOf: BlowOf): void;
  /** Se a tábua deste jogador acaba de ser pregada. `holding`: se ele ainda a tem; se não, sai a próxima que pegar. */
  nailed(holding: boolean): boolean;
  /** Enche um balde no porão: quanto veio, de 0 a 1. */
  dip(t: number): number;
  /** A água de um balde, despejada a bordo, volta ao porão. */
  pourBack(water: number): void;
}

export interface Session {
  readonly status: SessionStatus;
  readonly seat: number;
  readonly slot: ShipSlot;
  /** Identidade do mapa, para a API. */
  readonly map: string;
  /** Correção do relógio do mar, em milissegundos: vai para `SeaClock.offsetMs`. */
  readonly clockOffset: number;
  readonly resumed: Resumed;
  /** O que se baixou, para o painel de desenvolvimento. */
  readonly traffic: TrafficReport;
  /** Se este jogador é o responsável pelo navio agora: só então os encalhes e os pavios dele são daqui. */
  readonly responsible: boolean;

  /** Leva a sessão até `t`, no relógio do mar: rota, mãos, concessão, interpolação e envios. */
  update(t: number, self: SelfReport): void;
  /** A aba foi escondida ou voltou. Escondida, chame `update` ao menos uma vez por minuto: 5 min depois, a sessão acaba. */
  hide(hidden: boolean): void;
  readonly ships: readonly ShipState[];
  readonly mates: readonly MateState[];
  readonly lighthouse: LitAt;
  /** O contrato da tripulação. Só a API o muda. */
  readonly contract: ActiveContract | null;
  /** O mapa do tesouro de cada navio, pelo lugar dele, até o baú sair da terra. Sozinho, nenhum. */
  readonly treasures: readonly (ActiveTreasure | null)[];
  onEvent(listener: (event: SessionEvent) => void): Unsubscribe;

  /**
   * Começa a puxar ou girar, ou larga com `null`. O efeito aparece na hora. Quem corre, salta ou morre larga sozinho, e
   * uma queda da rede larga também os postos: quem chama confere `posts`.
   */
  work(hand: Hand | null): void;
  dropAnchor(): void;
  /** Assume um posto: falso se já é de alguém. */
  takePost(post: Post): Promise<boolean>;
  leavePost(post: Post): void;
  /** Pede algo aos baús, ao fogão, aos canhões ou às luminárias do próprio navio. Cada pedido é uma transação. */
  order(order: GearOrder): Promise<GearReply>;
  /** Move a mira do canhão assumido. */
  aim(gun: number, yaw: -1 | 0 | 1, pitch: -1 | 0 | 1): void;
  /** Muda a vista da mesa assumida. */
  moveChart(view: Chart['view']): void;
  toggleMarker(view: NonNullable<Chart['view']>): Promise<'placed' | 'removed' | 'full' | 'lost'>;
  /** O dano do próprio navio. Sozinho, ele fica fora da sessão, e isto não faz nada. */
  readonly damage: DamageOffice;
  /** A carga do mapa. */
  readonly cargo: CargoDesk & Pick<CargoKeeper, 'tend'>;
  /** Os achados do mapa e os baús enterrados: quem ficou com cada um. */
  readonly salvage: Salvage;
  /** Publica um arremesso e devolve o que todos vão ver, com a identidade: é esse que voa aqui. */
  throwItem(shot: Omit<ShotReport, 'seq' | 'by'>): { readonly id: string; readonly shot: ShotReport };
  /** Falso se já estava aceso. */
  lightBeacon(): Promise<boolean>;
  /** Encerra. O lugar no navio continua guardado. */
  close(): void;
}
