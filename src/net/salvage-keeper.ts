import type { GoodsKind } from '../economy/prices';
import { keyOf, type Claim, type MapNodes } from './schema';
import { SERVER_TIME, type Transport } from './transport';
import { Topic, type Wire } from './wire';

/** Um achado, ou um baú, que alguém quer pegar: o volume que ele vira. */
export interface Found {
  readonly spot: string;
  readonly cycle: number;
  readonly id: string;
  readonly kind: GoodsKind;
  /** Solto do fundo, no lugar de ir para as mãos: dali ele sobe. */
  readonly rising?: { readonly x: number; readonly z: number; readonly depth: number };
}
export interface Salvage {
  /** A semente do mapa, de que sai o que há em cada ponto. */
  readonly seed: number;
  /** O último ciclo em que alguém pegou o que havia num ponto, ou `null`. */
  takenIn(spot: string): number | null;
  /** Fica com ele, já nas mãos ou a caminho da superfície. `false`: alguém chegou antes. */
  claim(found: Found): Promise<boolean>;
}

const TRIES = 4;

/**
 * Quem ficou com cada achado, na rede. Primeiro uma transação registra quem foi, e só ela decide uma disputa; depois o
 * volume nasce nas mãos dessa pessoa, ou na água, se estava no fundo. Se a conexão cai entre as duas, ela insiste, e no
 * pior caso o achado se perde: nunca há dois.
 */
export class SalvageKeeper implements Salvage {
  readonly topic: Topic<ReadonlyMap<string, Claim>>;

  constructor(private readonly wire: Wire, private readonly transport: Transport, private readonly nodes: MapNodes, readonly seed: number, private readonly me: { readonly uid: string; readonly seat: number; online(): boolean }) {
    this.topic = new Topic(wire, nodes.claims);
  }

  takenIn(spot: string): number | null {
    return this.topic.value?.get(keyOf(spot))?.cycle ?? null;
  }

  async claim({ spot, cycle, id, kind, rising }: Found): Promise<boolean> {
    const { nodes, transport, me } = this;
    const claim = nodes.claim(spot);
    const cargo = nodes.cargo(id);
    for (let i = 0; i < TRIES && me.online(); i++) {
      try {
        const { value } = await transport.transact(claim.path, (raw) => {
          const last = claim.read(raw);
          return last && last.cycle >= cycle ? undefined : { ...(claim.write({ cycle, uid: me.uid, at: 0 }) as object), at: SERVER_TIME };
        });
        const winner = claim.read(value) ?? claim.read(await transport.read(claim.path));
        if (winner?.uid !== me.uid || winner.cycle !== cycle) return false;
        const raw = { ...(cargo.write({ id, kind, at: rising ? { in: 'water', x: rising.x, z: rising.z, depth: Math.max(rising.depth, 0), since: this.wire.now() } : { in: 'hands', player: String(me.seat) } }) as object), x: keyOf(spot) };
        // Já existe: foi esta mesma pessoa, numa tentativa de que não chegou a resposta.
        const put = await transport.transact(cargo.path, (now) => (now === null ? raw : undefined));
        const { at } = cargo.read(put.value) ?? {};
        return put.committed || (at?.in === 'hands' && at.player === String(me.seat));
      } catch {
        // Não se sabe se valeu: a volta seguinte relê.
      }
    }
    return false;
  }
}
