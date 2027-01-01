import type { ShipControls } from '../controls/ship-controls';
import type { Voyage } from '../controls/voyage';
import { STOCK_KINDS, type StockConfig, type StockKind, fullStock, type Ammo } from '../items/items';
import { FUSE_TIME, LOAD_TIME, type Cannon } from '../combat/cannon';
import type { Stove } from '../items/galley';
import { MAP, type LocalServer } from '../net/local-transport';
import type { Changes } from '../net/transport';
import { mapNodes, serverMs, type Hand, type Post } from '../net/schema';
import type { ShipState } from '../net/session';
import type { LitAt } from '../world/lighthouse';

const NODES = mapNodes(MAP);
/** O navio de quem está sozinho. */
const SLOT = 0;

/** O que o painel de desenvolvimento muda por fora na viagem de quem está sozinho, direto no banco dela, como faria a API. */
export class SoloBench {
  private helpers = 0;
  private helping = '';

  constructor(private readonly server: LocalServer) {}

  /** O navio passa a seguir esta rota. */
  sail(voyage: Voyage): void {
    this.put(NODES.voyage(SLOT), voyage);
  }

  rig({ sails, anchor }: Pick<ShipControls, 'sails' | 'anchor'>): void {
    this.server.put({
      ...Object.fromEntries(sails.map((sail, i) => [NODES.sail(SLOT, i).path, NODES.sail(SLOT, i).write(sail)])),
      [NODES.anchor(SLOT).path]: NODES.anchor(SLOT).write(anchor),
    });
  }

  restock(stores: StockConfig): void {
    const { fresh } = fullStock(stores);
    this.server.put(Object.fromEntries([[NODES.cooked(SLOT).path, null], ...STOCK_KINDS.map((kind) => [NODES.stock(SLOT, kind).path, NODES.stock(SLOT, kind).write(fresh[kind])])]) as Changes);
  }

  /** Mais do mesmo nos baús, sem passar do básico: o Armazém de quem está sozinho. */
  give(stores: StockConfig, have: number, item: StockKind, count: number): void {
    this.put(NODES.stock(SLOT, item), Math.min(have + count, fullStock(stores).fresh[item]));
  }

  /** O navio volta de um naufrágio: parado no porto, com tudo no lugar. */
  renew({ controls, voyage, gear: { stove, cannons } }: Pick<ShipState, 'controls' | 'voyage' | 'gear'>, stores: StockConfig): void {
    this.restock(stores);
    this.rig(controls);
    controls.yards.forEach((yard, i) => this.put(NODES.yard(SLOT, i), yard));
    controls.lamps.forEach((on, i) => this.put(NODES.lamp(SLOT, i), on));
    this.put(NODES.helm(SLOT), controls.helm);
    this.tend(stove);
    cannons.forEach((cannon, gun) => this.put(NODES.charge(SLOT, gun), cannon));
    this.sail(voyage);
  }

  /** O fogão grava o que já assou: o dano vai mudar. */
  tend(stove: Stove): void {
    this.put(NODES.stove(SLOT), stove);
  }

  /** Os canhões com o pavio no fim: os carregados ou, com `ammo`, todos. */
  prime(cannons: readonly Cannon[], ammo: Ammo | null, t: number): void {
    cannons.forEach(({ load }, gun) => {
      if (load || ammo) this.put(NODES.charge(SLOT, gun), { load: load ?? { ammo: ammo!, since: t - LOAD_TIME }, fuseAt: t - FUSE_TIME, firedAt: null });
    });
  }

  /** Quem assumiu cada posto, entre as pessoas de mentira. */
  man(posts: ShipState['posts'], before: ShipState['posts']): void {
    const changes: Record<string, Changes[string]> = {};
    for (const post of Object.keys(before) as Post[]) if (before[post] !== 0) changes[NODES.post(SLOT, post).path] = null;
    for (const [post, seat] of Object.entries(posts) as [Post, number][]) changes[NODES.post(SLOT, post).path] = NODES.post(SLOT, post).write(seat);
    this.server.put(changes);
  }

  light(litAt: LitAt): void {
    this.server.put({ [NODES.beacon.path]: litAt === null ? null : NODES.beacon.write(Math.round(serverMs(litAt))) });
  }

  /** Põe `count` ajudantes a fazer o mesmo que o jogador. Chamar a cada quadro. */
  help(count: number, hand: Hand | null): void {
    const now = JSON.stringify([count, count > 0 && hand]);
    if (now === this.helping) return;
    this.helping = now;
    const changes: Record<string, Changes[string]> = {};
    for (let seat = 1; seat <= Math.max(count, this.helpers); seat++) {
      const [player, hands] = [NODES.player(`ajudante-${seat}`), NODES.hands(seat)];
      if (count !== this.helpers) changes[player.path] = seat > count ? null : player.write({ ship: SLOT, seat, nickname: `Ajudante ${seat}`, joinedAt: this.server.now + seat });
      changes[hands.path] = seat > count || !hand ? null : hands.write({ work: hand, dropAnchor: false, buckets: 0 });
    }
    this.helpers = count;
    if (Object.keys(changes).length > 0) this.server.put(changes);
  }

  private put<T>({ path, write }: { readonly path: string; write(value: T): Changes[string] }, value: T): void {
    this.server.put({ [path]: write(value) });
  }
}
