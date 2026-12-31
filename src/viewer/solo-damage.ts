import { bail, intact, patch, strike, waterAt, type ShipDamage } from '../damage/damage';
import type { DamagedHull } from '../damage/hull';
import type { ShipSlot } from '../net/position';
import type { DamageSource } from './flooding';

/** O dano do navio de quem está sozinho, só neste cliente: não vai ao banco. O painel de desenvolvimento o muda por aqui. */
export class SoloDamage implements DamageSource {
  private damage: ShipDamage | null = null;

  /** `before` é chamado em `t`, antes de cada mudança: o fogão grava o que já assou com a água de até ali. */
  constructor(
    private readonly hull: DamagedHull,
    private readonly before: (t: number) => void = () => {},
  ) {}

  damageOf(slot: ShipSlot): ShipDamage | null {
    return slot === 0 ? this.damage : null;
  }

  pierce(slots: readonly number[], t: number): void {
    this.change(t, (damage) => strike(damage, { id: `dev:${t}:${slots}`, source: 'ball', t, holes: slots, masts: [], yards: [], helm: false, side: 1 }, this.hull));
  }

  /** Prega todos os furos abertos. */
  patchAll(t: number): void {
    this.change(t, (damage) => damage.holes.reduce((next, { slot }) => patch(next, this.hull, slot, t), damage));
  }

  /** Deixa o porão com esta parte de água, de 0 a 1. */
  fill(level: number, t: number): void {
    this.change(t, (damage) => bail(damage, this.hull, waterAt(damage, this.hull, t) - level * this.hull.capacity, t));
  }

  private change(t: number, next: (damage: ShipDamage) => ShipDamage): void {
    this.before(t);
    this.damage = next(this.damage ?? intact(this.hull, t));
  }
}
