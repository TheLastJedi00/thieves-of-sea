import { add, fulfil, settle, type Cargo, type CargoOrder } from './cargo';
import { spill, type Spilling } from './spill';

/**
 * De onde se lê a carga do mapa e a quem se pede para mexer nela. A de quem está sozinho fica
 * na memória; em rede, `CargoKeeper` responde pelo mesmo contrato, com uma transação por pedido.
 */
export interface CargoDesk {
  /** Quem este jogador é, em `at.player`. */
  readonly me: string;
  /** Tudo o que há agora. */
  readonly all: readonly Cargo[];
  /** `false`: alguém chegou antes, ou o lugar está ocupado. */
  ask(order: CargoOrder): Promise<boolean>;
  /** Solta o que há num navio que afunda. Só muda o que está nele: pode ser chamada a cada quadro. */
  spill(wreck: Spilling): void;
}

/** A carga de quem está sozinho, na memória. */
export class LocalCargoDesk implements CargoDesk {
  readonly me = 'eu';
  private list: readonly Cargo[] = [];

  constructor(private readonly now: () => number) {}

  get all(): readonly Cargo[] {
    return (this.list = settle(this.list, this.now()));
  }

  async ask(order: CargoOrder): Promise<boolean> {
    return this.accept(fulfil(this.list, order, this.now()));
  }

  spill(wreck: Spilling): void {
    const now = this.now();
    this.list = spill(this.list, wreck, now);
  }

  /** Põe no mapa um volume que ninguém trouxe: o painel de desenvolvimento. */
  add(cargo: Cargo): boolean {
    return this.accept(add(this.list, cargo, this.now()));
  }

  private accept(next: readonly Cargo[] | null): boolean {
    if (next) this.list = next;
    return next !== null;
  }
}
