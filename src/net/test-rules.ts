import type { Json } from './codec';
import type { Guard, MemoryServer } from './memory-transport';
import type { ShipSlot } from './position';
import { isHeld, LEASE_TIME, mapNodes, seaTime } from './schema';
import { lighthouseLit } from '../world/lighthouse';

/** As regras do banco que a lógica da sessão supõe, resumidas para os testes. As de verdade ficam em `firebase/`. */
export interface Seated {
  readonly seat: number;
  readonly slot: ShipSlot;
}

const at = (value: Json, key: string): Json => (typeof value === 'object' && value !== null ? ((value as Record<string, Json>)[key] ?? null) : null);

export function sessionRules(server: MemoryServer, map: string, seats: Readonly<Record<string, Seated>>): Guard {
  const nodes = mapNodes(map);
  return ({ client, path, before, after, now: instant }) => {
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
    if (Number(owner) !== me.slot) return false;
    switch (kind) {
      case 'q':
        if (after === null) return at(before, 'j') === me.seat;
        return at(after, 'j') === me.seat && at(after, 't') === now && (before === null || at(before, 'j') === me.seat || now >= (at(before, 't') as number) + LEASE_TIME);
      case 'r':
      case 'c':
        return held();
      case 'e': {
        const [what, which] = rest;
        if (what === 's') return typeof after === 'number' && after >= 0 && (before === null || Math.abs(after - (before as number)) === 1);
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
