import { cycleStart, foundAt, isLootTime, LOOT_CYCLE, LOOT_GRACE, lootCycle, seaLootAt } from '../economy/loot';
import { findId } from '../net/schema';
import type { Found, Salvage } from '../net/salvage-keeper';
import { WORLD } from '../player/frames';
import type { Vec3 } from '../player/nav';
import { ISLANDS } from '../world/islands';
import { findSpotsOf } from '../world/places';
import { FLOAT_TIME, type Cargo, type CargoOrder, type Resting } from './cargo';
import type { CargoDesk } from './desk';
import type { Spilling } from './spill';

/** Até onde se procuram achados, em metros: o mesmo até onde um volume se desenha. */
export const FIND_REACH = 260;
/** A que distância do jogador um ponto se enche ou se esvazia, em metros. */
export const UNSEEN = 60;
/** Segundos entre duas procuras. */
const LOOK = 0.5;

/** O ciclo anterior, que ainda pode estar à vista, e o seguinte, para saber quem já está ao lado quando ele começar. */
const around = (cycle: number): readonly number[] => [cycle - 1, cycle, cycle + 1];

interface Lying {
  readonly found: Found;
  readonly cargo: Cargo;
  readonly x: number;
  readonly z: number;
}

/**
 * A carga do mapa mais o que ainda ninguém pegou. Um achado é um volume como os outros, para as mãos e para a tela, mas
 * só este cliente o põe ali, pela semente do mapa: ele passa a existir na rede quando alguém o pega.
 */
export class SalvageDesk implements CargoDesk {
  private lying: readonly Lying[] = [];
  private joined: { readonly base: readonly Cargo[]; readonly lying: readonly Lying[]; readonly all: readonly Cargo[] } | null = null;
  private lookedAt = -Infinity;
  /** Desde quando o jogador está ao lado de cada ponto. */
  private nearSince = new Map<string, number>();
  /** O que se está pegando: fica onde está até a resposta. */
  private readonly asked = new Set<string>();
  private readonly spots = new Map<string, ReturnType<typeof findSpotsOf>>();
  private sea: readonly Lying[] = [];
  private seaCycle = -1;

  constructor(private readonly base: CargoDesk, private readonly salvage: Salvage, private readonly map: string) {}

  get me(): string {
    return this.base.me;
  }

  get all(): readonly Cargo[] {
    const base = this.base.all;
    const { lying, joined } = this;
    if (joined?.base === base && joined.lying === lying) return joined.all;
    const all = lying.length === 0 ? base : [...base, ...lying.filter(({ cargo }) => !base.some(({ id }) => id === cargo.id)).map(({ cargo }) => cargo)];
    this.joined = { base, lying, all };
    return all;
  }

  async ask(order: CargoOrder): Promise<boolean> {
    const it = order.kind !== 'put' && this.lying.find(({ cargo }) => cargo.id === order.id);
    if (!it || this.base.all.some(({ id }) => id === it.cargo.id)) return this.base.ask(order);
    const { id } = it.cargo;
    this.asked.add(id);
    const done = await this.salvage.claim(order.kind === 'raise' ? { ...it.found, rising: order } : it.found);
    this.asked.delete(id);
    this.lying = this.lying.filter((other) => other.cargo.id !== id);
    return done;
  }

  spill(wreck: Spilling): void {
    this.base.spill(wreck);
  }

  /** O que há em volta de `eye` em `t`. Chamar a cada quadro. */
  look(eye: Readonly<Pick<Vec3, 'x' | 'z'>>, t: number): void {
    if (Math.abs(t - this.lookedAt) < LOOK) return;
    this.lookedAt = t;
    const shown = new Set(this.lying.map(({ cargo }) => cargo.id));
    const near = new Map<string, number>();
    const next = [...this.ashore(eye, t), ...this.afloat(t)].filter(({ found: { spot, cycle }, cargo: { id }, x, z }) => {
      const away = Math.hypot(x - eye.x, z - eye.z);
      if (away > FIND_REACH) return false;
      const beside = away < UNSEEN;
      if (beside) near.set(id, this.nearSince.get(id) ?? t);
      if (this.asked.has(id)) return true;
      if (!isLootTime(spot, cycle, t) || (this.salvage.takenIn(spot) ?? -1) >= cycle) return false;
      const current = cycle === lootCycle(spot, t);
      // Nada aparece nem some diante de quem já estava ali.
      return shown.has(id) ? current || beside : current && (!beside || near.get(id)! >= cycleStart(spot, cycle));
    });
    this.nearSince = near;
    if (next.length !== this.lying.length || next.some(({ cargo }, i) => cargo.id !== this.lying[i].cargo.id)) this.lying = next;
  }

  /** Os pontos das ilhas por perto, com o que há em cada um. */
  private ashore(eye: Readonly<Pick<Vec3, 'x' | 'z'>>, t: number): Lying[] {
    return ISLANDS.filter(({ x, z, radius, shoal }) => Math.hypot(x - eye.x, z - eye.z) < radius + shoal + FIND_REACH).flatMap((island) => {
      if (!this.spots.has(island.id)) this.spots.set(island.id, findSpotsOf(island));
      return this.spots.get(island.id)!.flatMap(({ id, x, y, z }) => {
        if (Math.hypot(x - eye.x, z - eye.z) > FIND_REACH) return [];
        const now = lootCycle(id, t);
        return around(now).flatMap((cycle) => this.lie(id, cycle, () => ({ in: 'ground', frame: WORLD.id, x, y, z, since: cycleStart(id, cycle) })));
      });
    });
  }

  private afloat(t: number): readonly Lying[] {
    const now = lootCycle('mar.1', t);
    if (now !== this.seaCycle) {
      this.seaCycle = now;
      // Começa a afundar quando já não dá para o pegar.
      this.sea = around(now).flatMap((cycle) => seaLootAt(this.salvage.seed, cycle).flatMap(({ id, x, z }) => this.lie(id, cycle, () => ({ in: 'water', x, z, depth: 0, since: cycleStart(id, cycle) + LOOT_CYCLE + LOOT_GRACE - FLOAT_TIME }))));
    }
    return this.sea;
  }

  private lie(spot: string, cycle: number, at: () => Resting & { readonly x: number; readonly z: number }): Lying[] {
    const goods = foundAt(this.salvage.seed, spot, cycle);
    if (!goods) return [];
    const id = findId(this.map, spot, cycle);
    return [{ found: { spot, cycle, id, kind: goods.kind }, cargo: { id, kind: goods.kind, at: at() }, x: goods.x, z: goods.z }];
  }
}
