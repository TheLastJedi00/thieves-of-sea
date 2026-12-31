import { expect, it } from 'vitest';
import { CAPTAIN_TIME } from '../net/captaincy';
import { HIDDEN_TIME, IDLE_TIME, IDLE_WARNING } from '../net/live-session';
import { MemoryServer, type MemoryTransport, type Network } from '../net/memory-transport';
import { ROOT, type Crew, type ShipId } from '../net/schema';
import { Dock, type DockEnd } from './dock';

const CREW = 'crew00000000';
const node = ROOT.crew(CREW);

/** Um cais com a tripulação que a API teria gravado. */
class Quay {
  readonly server = new MemoryServer();
  private readonly docks: Dock[] = [];

  constructor(names: readonly string[], ship: ShipId = 'galleon') {
    const joinedAt = this.server.now;
    this.put({ code: 'ABCDEF', ship, captain: names[0], createdAt: joinedAt, sailing: null, members: Object.fromEntries(names.map((name, place) => [name, { nickname: `Marujo ${name}`, place, joinedAt: joinedAt + place }])) });
  }

  get crew(): Crew {
    return node.read(this.server.peek(node.path))!;
  }
  put(crew: Crew | null): void {
    this.server.put({ [node.path]: crew && node.write(crew) });
  }

  async arrive(uid: string, connection = `aba-${uid}`, network: Partial<Network> = { delay: 80 }) {
    const link = this.server.connect(uid, network);
    const ends: DockEnd[] = [];
    const dock = new Dock({ transport: link, crew: CREW, uid, connection, deviceNow: () => link.deviceNow(), onChange: () => {}, onEnd: (reason) => ends.push(reason) });
    this.docks.push(dock);
    const opened = dock.open();
    await this.run(2000);
    await opened;
    return { link: link as MemoryTransport, dock, ends };
  }

  async run(ms: number): Promise<void> {
    for (let left = ms; left > 0; left -= 1000) {
      await this.server.advance(Math.min(left, 1000));
      for (const dock of this.docks) dock.update();
    }
  }
  present(place: number): number {
    return Object.keys((this.server.peek(`on/${CREW}/${place}`) as object | null) ?? {}).length;
  }
}
const seen = ({ state }: Dock) => state!.mates.map(({ nickname, present, captain }) => `${nickname.slice(7)}${captain ? '*' : ''}${present ? '' : '?'}`).join(' ');

it('mostra quem chegou, quem falta e quem manda, e a queda apaga a presença e deixa a hora', async () => {
  const quay = new Quay(['ana', 'bia']);
  const ana = await quay.arrive('ana');
  expect([seen(ana.dock), ana.dock.state!.captain, ana.dock.state!.size]).toEqual(['ana* bia?', true, 4]);
  const bia = await quay.arrive('bia');
  expect([seen(ana.dock), seen(bia.dock), bia.dock.state!.captain]).toEqual(['ana* bia', 'ana* bia', false]);
  bia.link.drop();
  await quay.run(1000);
  expect([seen(ana.dock), quay.present(1)]).toEqual(['ana* bia?', 0]);
  expect(quay.server.peek(ROOT.leftAt(CREW, 1).path)).toBeGreaterThan(quay.server.now - 2000);
});

it('capitão fora por mais de 30 s: o mais antigo presente passa a mandar', async () => {
  const quay = new Quay(['ana', 'bia', 'caio']);
  const [ana, bia, caio] = [await quay.arrive('ana'), await quay.arrive('bia'), await quay.arrive('caio')];
  ana.link.drop();
  await quay.run(CAPTAIN_TIME - 3000);
  expect([seen(bia.dock), bia.dock.state!.captain]).toEqual(['ana*? bia caio', false]);
  await quay.run(6000);
  expect([seen(caio.dock), bia.dock.state!.captain, caio.dock.state!.captain]).toEqual(['ana? bia* caio', true, false]);
  ana.link.restore();
  await quay.run(2000);
  expect(seen(bia.dock)).toBe('ana* bia caio');
});

it('quem cai vê que está sem rede, volta sozinho e deixa uma presença só', async () => {
  const quay = new Quay(['ana', 'bia']);
  const [ana] = [await quay.arrive('ana', 'aba', { delay: 80, noticeTime: 10_000 }), await quay.arrive('bia')];
  ana.link.drop();
  await quay.run(1000);
  expect(ana.dock.state!.online).toBe(true);
  await quay.run(2000);
  expect(ana.dock.state!.online).toBe(false);
  ana.link.restore();
  await quay.run(20_000);
  expect([ana.dock.state!.online, ana.ends, quay.present(0)]).toEqual([true, [], 1]);
});

it('a mesma conta em duas abas: vale a mais nova, também quando a outra volta de uma queda', async () => {
  const quay = new Quay(['ana']);
  const first = await quay.arrive('ana', 'primeira');
  const second = await quay.arrive('ana', 'segunda');
  expect([first.ends, second.ends, quay.present(0)]).toEqual([['elsewhere'], [], 1]);
  second.link.drop();
  await quay.run(3000);
  const third = await quay.arrive('ana', 'terceira');
  second.link.restore();
  await quay.run(3000);
  expect([second.ends, third.ends, quay.present(0)]).toEqual([['elsewhere'], [], 1]);
});

it('zarpar, perder o lugar e o fim da tripulação encerram a espera', async () => {
  const quay = new Quay(['ana', 'bia', 'caio']);
  const [ana, bia] = [await quay.arrive('ana'), await quay.arrive('bia')];
  const { bia: _, ...members } = quay.crew.members;
  quay.put({ ...quay.crew, members });
  await quay.run(1000);
  expect([ana.ends, bia.ends]).toEqual([[], ['gone']]);
  quay.put({ ...quay.crew, sailing: { map: 'aB3dE9', slot: 2 } });
  await quay.run(1000);
  expect([ana.ends, quay.present(0)]).toEqual([['sailing'], 0]);
  const late = await quay.arrive('caio');
  expect(late.ends).toEqual(['sailing']);
  quay.put(null);
  expect((await quay.arrive('ana')).ends).toEqual(['gone']);
});

it('com o navio trocado, quem mudou de lugar registra a presença no novo', async () => {
  const quay = new Quay(['ana', 'bia', 'caio']);
  const [ana, caio] = [await quay.arrive('ana'), await quay.arrive('caio')];
  // Como a API: Bia saiu, Caio passa do lugar 2 para o 1, e a presença antiga se apaga.
  const { ana: first, caio: last } = quay.crew.members;
  quay.put({ ...quay.crew, ship: 'sloop', members: { ana: first, caio: { ...last, place: 1 } } });
  quay.server.put({ [`on/${CREW}/2`]: null });
  await quay.run(2000);
  expect([quay.present(1), quay.present(2), seen(ana.dock), caio.ends]).toEqual([1, 0, 'ana* caio', []]);
  caio.link.drop();
  await quay.run(1000);
  expect([quay.present(1), quay.server.peek(ROOT.leftAt(CREW, 2).path)]).toEqual([0, null]);
});

it('15 min sem comandos saem do cais, com aviso 1 min antes, e a aba escondida, em 5', async () => {
  const quay = new Quay(['ana', 'bia']);
  const [ana, bia] = [await quay.arrive('ana'), await quay.arrive('bia')];
  await quay.run(IDLE_TIME - IDLE_WARNING - 10_000);
  expect(ana.dock.state!.drowsy).toBe(false);
  await quay.run(12_000);
  expect(ana.dock.state!.drowsy).toBe(true);
  ana.dock.touch();
  await quay.run(IDLE_WARNING);
  expect([ana.ends, ana.dock.state!.drowsy, bia.ends, quay.present(1)]).toEqual([[], false, ['idle'], 0]);
  ana.dock.hide(true);
  await quay.run(HIDDEN_TIME - 5000);
  expect(ana.ends).toEqual([]);
  await quay.run(6000);
  expect(ana.ends).toEqual(['hidden']);
});
