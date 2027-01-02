import type { ItemKind, StockKind } from '../../../src/items/items';
import { ITEM_KINDS } from '../../../src/items/items';

/** O que se sabe dos itens de um navio: o que entrou, o que se gastou e o que uma queda deixou em dúvida. */
export class Hold {
  readonly entered: Record<ItemKind, number>;
  readonly used = Object.fromEntries(ITEM_KINDS.map((kind) => [kind, 0])) as Record<ItemKind, number>;
  readonly doubts = Object.fromEntries(ITEM_KINDS.map((kind) => [kind, 0])) as Record<ItemKind, number>;
  /** De que item não se sabe: pode ser qualquer um. */
  unknown = 0;

  /** `life`: a vida do navio que esta conta acompanha. O naufrágio começa outra, com o que ficou nas mãos (`kept`). */
  constructor(full: Readonly<Record<StockKind, number>>, readonly life = 0, kept: readonly ItemKind[] = []) {
    // Balde, pá, mapa e armas não se guardam: os do navio são sempre os mesmos.
    this.entered = { ...full, bucket: 0, shovel: 0, map: 0, sword: 0, revolver: 0, rifle: 0 };
    for (const kind of kept) this.entered[kind]++;
  }

  spent(kind: ItemKind): void {
    this.used[kind]++;
  }

  doubt(kind: ItemKind | null): void {
    if (kind) this.doubts[kind]++;
    else this.unknown++;
  }

  /** Quantos sobram a mais ou a menos do que a conta permite: 0 é o certo. `present`: os que ainda existem. */
  verdict(kind: ItemKind, present: number): { readonly extra: number; readonly missing: number } {
    const most = this.entered[kind] - this.used[kind];
    return { extra: Math.max(0, present - most), missing: Math.max(0, most - this.doubts[kind] - this.unknown - present) };
  }
}
