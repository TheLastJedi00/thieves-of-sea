import type { Seabed } from '../controls/grounding';
import type { ShipId } from '../net/schema';
import type { Session } from '../net/session';
import type { Bank } from '../net/teller';
import type { ShipModel } from '../net/ship-model';

/** O que a entrada pede ao jogo que roda atrás dela. `main.ts` o cumpre, e a entrada não conhece mais nada dele. */
export interface GamePort {
  /** Hora do aparelho, em milissegundos: a mesma fonte do relógio do mar. */
  deviceNow(): number;
  modelOf(ship: ShipId): ShipModel;
  readonly seabed: Seabed;
  /** Baixa e monta antes, em fatias, o que pode aparecer no mapa. Chamar de novo não refaz, a não ser o que falhou. */
  prepare(): Promise<void>;
  /** Mostra este navio na espera. */
  preview(ship: ShipId): void;
  /** A sessão está aberta: o jogo passa a ser ela, até acabar ou `ashore`. `bank`: a conta de quem joga, para as lojas. */
  board(session: Session, bank: Bank): void;
  /** A viagem em rede acabou: o jogo volta a ser o de quem está sozinho. */
  ashore(): void;
  /** Com uma tela na frente, as mãos ficam paradas. */
  pause(paused: boolean): void;
  announce(text: string): void;
}
