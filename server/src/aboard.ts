import { mapNodes, MAP_ID_PATTERN, seaTime, type MapNodes, type Player, type ShipInfo } from '../../src/net/schema';
import type { ShipSlot } from '../../src/net/position';
import type { Bank } from './bank';
import { Refusal } from './errors';

/** Quem pede, no navio dele, e com quem está. */
export interface Aboard {
  readonly uid: string;
  readonly map: string;
  readonly m: MapNodes;
  readonly slot: ShipSlot;
  readonly seat: number;
  readonly ship: ShipInfo;
  /** Todos do mapa, por conta. */
  readonly players: Readonly<Record<string, Player>>;
}

/** Recusa quem não é de nenhum navio do mapa. */
export async function aboard(bank: Bank, uid: string, map: unknown): Promise<Aboard> {
  if (typeof map !== 'string' || !MAP_ID_PATTERN.test(map)) throw new Refusal('invalid');
  const m = mapNodes(map);
  const [players, ships] = await Promise.all([bank.read(m.players), bank.get(`${m.root}/b`)]);
  const me = players?.[uid];
  const ship = me && m.ship(me.ship).read((ships as Record<string, unknown> | null)?.[me.ship]);
  if (!players || !me || !ship) throw new Refusal('not-aboard');
  return { uid, map, m, slot: me.ship, seat: me.seat, ship, players };
}

/** Recusa quem não está em terra firme a até `reach` metros de um ponto. */
export async function checkNear(bank: Bank, { m, seat }: Aboard, at: { readonly x: number; readonly z: number }, reach: number, now: number): Promise<void> {
  const body = await bank.read(m.position(seat, () => seaTime(now)));
  if (!body || body.ship !== null || Math.hypot(body.x - at.x, body.z - at.z) > reach) throw new Refusal('too-far');
}
