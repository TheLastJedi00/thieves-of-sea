import { describe, expect, it } from 'vitest';
import type { ActiveContract } from './schema';
import { Fleet, MAP, nodes, OPEN } from './test-fleet';

const near = { ...OPEN, x: OPEN.x + 80 };
const CONTRACT: ActiveContract = { id: 'abcDEF012345', from: 'porto-do-meio', to: 'porto-da-quilha', value: 120, dueAt: 31_400_000, crates: [1, 2] };

describe('o que a API grava da economia chega à sessão', () => {
  const open = () => new Fleet([{ ship: 'sloop', crew: 2, place: OPEN }, { ship: 'sloop', crew: 1, place: near }]).open();

  it('a aparência de cada navio, também a que muda no meio da viagem, sem refazer o navio nem soltar ninguém', async () => {
    const fleet = await open();
    const [own, , other] = fleet.sailors;
    expect(own.shipOf().livery ?? null).toBeNull();
    const frame = own.shipOf().voyage;
    const info = nodes.ship(0).read(fleet.server.peek(nodes.ship(0).path))!;
    fleet.server.put({ [nodes.ship(0).path]: nodes.ship(0).write({ ...info, livery: '3.0.0.1.2' }) });
    await fleet.run(500);
    expect([own.shipOf().livery, other.shipOf(0).livery, own.shipOf(1).livery ?? null]).toEqual(['3.0.0.1.2', '3.0.0.1.2', null]);
    expect(own.shipOf().voyage.course.startedAt).toBe(frame.course.startedAt);
    expect(own.session.status).toBe('online');
  });

  it('a roupa de cada pessoa, sem anunciar que ela saiu e voltou', async () => {
    const fleet = await open();
    const [own, mate] = fleet.sailors;
    const node = nodes.player(mate.uid);
    const before = own.events.length;
    fleet.server.put({ [node.path]: node.write({ ...node.read(fleet.server.peek(node.path))!, outfit: 4 }) });
    await fleet.run(500);
    expect(own.session.mates.find(({ seat }) => seat === mate.seat)!.outfit).toBe(4);
    expect(own.events.slice(before).filter(({ kind }) => kind === 'left' || kind === 'joined')).toEqual([]);
  });

  it('o contrato, só à tripulação que o aceitou', async () => {
    const fleet = await open();
    const [own, mate, other] = fleet.sailors;
    expect([own.session.map, own.session.contract]).toEqual([MAP, null]);
    fleet.server.put({ [nodes.contract(0).path]: nodes.contract(0).write(CONTRACT) });
    await fleet.run(500);
    expect([own, mate, other].map(({ session }) => session.contract)).toEqual([CONTRACT, CONTRACT, null]);
    fleet.server.put({ [nodes.contract(0).path]: null });
    await fleet.run(500);
    expect(own.session.contract).toBeNull();
  });
});
