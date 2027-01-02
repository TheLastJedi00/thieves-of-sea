import type { Json } from './codec';
import type { Guard, MemoryServer } from './memory-transport';
import type { ShipSlot } from './position';
import { pileOf } from '../items/inventory';
import type { StockKind } from '../items/items';
import { CLAIM_TIME, isHeld, LEASE_TIME, mapNodes, MAX_TRAVEL_SPEED, seaTime } from './schema';
import { STAGES } from '../damage/sinking';
import { HARBORS } from '../world/harbors';
import { goneAt } from '../cargo/cargo';
import { lighthouseLit } from '../world/lighthouse';

/** As regras do banco que a lógica da sessão supõe, resumidas para os testes. As de verdade ficam em `firebase/`. */
export interface Seated {
  readonly seat: number;
  readonly slot: ShipSlot;
}

const at = (value: Json, key: string): Json => (typeof value === 'object' && value !== null ? ((value as Record<string, Json>)[key] ?? null) : null);

const inHarbor = (at: { readonly x: number; readonly z: number } | undefined): boolean => at !== undefined && HARBORS.some(({ place }) => Math.hypot(at.x - place.x, at.z - place.z) < 1);

/** Se `me` pode levar um volume de um lugar a outro. */
function carries(server: MemoryServer, map: string, me: Seated, before: Json, after: Json, t: number): boolean {
  const { read } = mapNodes(map).cargo('x');
  const [was, is] = [read(before)?.at, read(after)?.at];
  if (!was) return false;
  if (!is) return after === null && goneAt(was) <= t;
  if (was.in === 'hands') return is.in !== 'hands' && (was.player === String(me.seat) || server.peek(`on/${map}/${was.player}`) === null);
  if (is.in === 'hands') return is.player === String(me.seat);
  return (was.in === 'ship' && is.in === 'ship' && was.ship === is.ship) || (was.in !== 'water' && is.in === 'water');
}

export function sessionRules(server: MemoryServer, map: string, seats: Readonly<Record<string, Seated>>): Guard {
  const nodes = mapNodes(map);
  return ({ client, path, before, after, now: instant, changes }) => {
    // A hora do servidor é gravada em milissegundos inteiros.
    const now = Math.round(instant);
    const me = seats[client];
    if (!me) return false;
    const [root, ...keys] = path.split('/');
    if (root === 'on') return keys[0] === map && Number(keys[1]) === me.seat && (after === null || after === now);
    if (root !== 'm' || keys[0] !== map) return false;
    const [, kind, owner, ...rest] = keys;
    const held = (): boolean => {
      const lease = nodes.lease(me.slot).read(server.peek(nodes.lease(me.slot).path));
      return isHeld(lease, now) && lease.seat === me.seat;
    };
    if (kind === 'f') return after === now && (before === null || !lighthouseLit(seaTime(before as number), seaTime(now)));
    if (kind === 'off') return Number(owner) === me.seat && after === now;
    if (['p', 'l', 'h', 'i', 'v', 's'].includes(kind)) return Number(owner) === me.seat;
    if (kind === 'x') return at(after, 'u') === client && at(after, 'at') === now && (before === null || (at(after, 'c') as number) > (at(before, 'c') as number));
    if (kind === 'g' && before === null) {
      const claim = nodes.claim(String(at(after, 'x'))).read(server.peek(nodes.claim(String(at(after, 'x'))).path));
      return (at(after, 'h') === me.seat || at(after, 'w') !== null) && claim?.uid === client && now < claim.at + CLAIM_TIME;
    }
    if (kind === 'g') return before !== null && carries(server, map, me, before, after, seaTime(now));
    if (Number(owner) !== me.slot) return false;
    /** Se a gravação dá uma vida nova ao navio. */
    const reborn = (): boolean => {
      const { path: at, read } = nodes.damage(me.slot);
      return (read(changes[at])?.damage.life ?? 0) === (read(server.peek(at))?.damage.life ?? 0) + 1;
    };
    switch (kind) {
      case 'q':
        if (after === null) return at(before, 'j') === me.seat;
        return at(after, 'j') === me.seat && at(after, 't') === now && (before === null || at(before, 'j') === me.seat || now >= (at(before, 't') as number) + LEASE_TIME);
      case 'd': {
        const { read } = nodes.damage(me.slot);
        const [was, is] = [read(before)?.damage, read(after)?.damage];
        if (!is || !held()) return false;
        if (is.life === (was?.life ?? 0)) return true;
        return is.life === (was?.life ?? 0) + 1 && was !== undefined && seaTime(now) + 2 >= was.water.since + STAGES.back && inHarbor(nodes.voyage(me.slot).read(changes[nodes.voyage(me.slot).path])?.course);
      }
      case 'r': {
        const { read } = nodes.voyage(me.slot);
        const [was, is] = [read(before)?.course, read(after)?.course];
        if (!was || !is || !held()) return false;
        const elapsed = is.startedAt - was.startedAt;
        return elapsed >= 0 && is.startedAt <= seaTime(now) + 2 && (Math.hypot(is.x - was.x, is.z - was.z) <= MAX_TRAVEL_SPEED * elapsed + 5 || (reborn() && is.speed === 0 && inHarbor(is)));
      }
      case 'c':
        return held();
      case 'e': {
        const [what, which] = rest;
        if (what === 's') return typeof after === 'number' && after >= 0 && (before === null || (after !== before && Math.abs(after - (before as number)) <= pileOf(which as StockKind)) || (held() && reborn()));
        if (what === 'p') return after === null ? before === me.seat || before === null : after === me.seat && (before === null || before === me.seat);
        if (what === 'a') return server.peek(nodes.post(me.slot, `gun${Number(which)}`).path) === me.seat;
        // Só o responsável dispara; carregar e acender não mudam o último tiro.
        if (what === 'c') return at(before, 't') === at(after, 't') || held();
        return true;
      }
      default:
        return false;
    }
  };
}
